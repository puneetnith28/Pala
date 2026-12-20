import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
  type QueryCommandInput,
} from '@aws-sdk/lib-dynamodb';
import { AlertSchema, DeviceSchema, PredictionSchema, ReadingSchema, type Config, awsClientConfig } from '@pala/core';
import { z } from 'zod';
import { type DeviceSeen, type Repo, type StoredReading, type StoredRiskState, clampLimit } from './repo';

const RISK_STATE_SK = 'STATE#RISK';
const StoredRiskStateSchema = z.object({
  confirmed: z.enum(['GREEN', 'WATCH', 'DANGER', 'UNKNOWN']),
  pending: z.enum(['GREEN', 'WATCH', 'DANGER', 'UNKNOWN']).optional(),
  pendingCount: z.number().int().nonnegative(),
  evening: z.string(),
  updatedTs: z.string(),
});

/** Readings expire this long after the API RECEIVED them (never based on data time). */
export const READING_TTL_SECONDS = 7 * 24 * 3600;
/** Alert claims only need to outlive one frost night; DynamoDB TTL then removes them. */
export const ALERT_CLAIM_TTL_SECONDS = 3 * 24 * 3600;

const KEY_FIELDS = ['PK', 'SK', 'ttl'] as const;
const StoredReadingSchema = ReadingSchema.extend({ receivedAt: z.string() });

const devPk = (id: string) => `DEV#${id}`;
const fieldPk = (id: string) => `FIELD#${id}`;
const META = 'META';

function stripKeys(item: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(item).filter(([k]) => !(KEY_FIELDS as readonly string[]).includes(k)));
}

export function readingTtl(receivedAt: string): number {
  return Math.floor(Date.parse(receivedAt) / 1000) + READING_TTL_SECONDS;
}

/** Builds the document client. A configured endpoint means a local stand-in such as DynamoDB Local. */
export function createDocumentClient(cfg: Config): DynamoDBDocumentClient {
  const base = awsClientConfig(cfg);
  const hasEnvCredentials = !!process.env.AWS_ACCESS_KEY_ID || !!process.env.AWS_PROFILE;
  const localCredentials = cfg.awsEndpointUrl && !hasEnvCredentials ? { credentials: { accessKeyId: 'local', secretAccessKey: 'local' } } : {};
  return DynamoDBDocumentClient.from(new DynamoDBClient({ ...base, ...localCredentials }), {
    marshallOptions: { removeUndefinedValues: true },
  });
}

export function createDynamoRepo(doc: DynamoDBDocumentClient, table: string): Repo {
  /** Runs a query, following pagination until `limit` items are collected. */
  const queryAll = async (input: Omit<QueryCommandInput, 'TableName'>, limit: number): Promise<Record<string, unknown>[]> => {
    const items: Record<string, unknown>[] = [];
    let startKey: Record<string, unknown> | undefined;
    do {
      const page = await doc.send(new QueryCommand({ ...input, TableName: table, Limit: limit - items.length, ExclusiveStartKey: startKey }));
      items.push(...((page.Items ?? []) as Record<string, unknown>[]));
      startKey = page.LastEvaluatedKey as Record<string, unknown> | undefined;
    } while (startKey && items.length < limit);
    return items;
  };

  const toReading = (item: Record<string, unknown>): StoredReading => StoredReadingSchema.parse(stripKeys(item));

  return {
    async putReadingIdempotent(reading) {
      try {
        await doc.send(
          new PutCommand({
            TableName: table,
            Item: { PK: devPk(reading.deviceId), SK: `R#${reading.ts}`, ...reading, ttl: readingTtl(reading.receivedAt) },
            ConditionExpression: 'attribute_not_exists(PK)',
          }),
        );
        return true;
      } catch (err) {
        if (err instanceof ConditionalCheckFailedException) return false;
        throw err;
      }
    },

    async queryReadings(deviceId, fromTs, toTs, limit) {
      // An empty window (a daytime run asks from tonight's sunset up to now): DynamoDB rejects a
      // BETWEEN whose bounds are reversed, so answer it here, as the in-memory store does.
      if (fromTs > toTs) return [];
      const items = await queryAll(
        {
          KeyConditionExpression: 'PK = :pk AND SK BETWEEN :from AND :to',
          ExpressionAttributeValues: { ':pk': devPk(deviceId), ':from': `R#${fromTs}`, ':to': `R#${toTs}` },
          ScanIndexForward: true,
        },
        clampLimit(limit),
      );
      return items.map(toReading);
    },

    async latestReadings(deviceId, limit) {
      const items = await queryAll(
        {
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :r)',
          ExpressionAttributeValues: { ':pk': devPk(deviceId), ':r': 'R#' },
          ScanIndexForward: false,
        },
        clampLimit(limit),
      );
      return items.map(toReading).reverse();
    },

    async getDevice(deviceId) {
      const res = await doc.send(new GetCommand({ TableName: table, Key: { PK: devPk(deviceId), SK: META } }));
      return res.Item ? DeviceSchema.parse(stripKeys(res.Item)) : undefined;
    },

    async putDevice(device) {
      await doc.send(new PutCommand({ TableName: table, Item: { PK: devPk(device.deviceId), SK: META, ...device } }));
    },

    async recordDeviceSeen(seen: DeviceSeen) {
      const Key = { PK: devPk(seen.deviceId), SK: META };
      await doc.send(
        new UpdateCommand({
          TableName: table,
          Key,
          UpdateExpression:
            'SET deviceId = :id, lastReceivedAt = :r, fwVersion = :fw, fieldId = if_not_exists(fieldId, :f), ' +
            'heightCm = if_not_exists(heightCm, :h), calibrationOffsetC = if_not_exists(calibrationOffsetC, :zero)',
          ExpressionAttributeValues: {
            ':id': seen.deviceId,
            ':r': seen.receivedAt,
            ':fw': seen.fwVersion,
            ':f': seen.defaultFieldId,
            ':h': seen.heightCm,
            ':zero': 0,
          },
        }),
      );
      try {
        await doc.send(
          new UpdateCommand({
            TableName: table,
            Key,
            UpdateExpression: 'SET lastSeenTs = :ts',
            ConditionExpression: 'attribute_not_exists(lastSeenTs) OR lastSeenTs < :ts',
            ExpressionAttributeValues: { ':ts': seen.ts },
          }),
        );
      } catch (err) {
        if (!(err instanceof ConditionalCheckFailedException)) throw err; // older reading: keep newer lastSeenTs
      }
    },

    async putPrediction(prediction) {
      await doc.send(new PutCommand({ TableName: table, Item: { PK: fieldPk(prediction.fieldId), SK: `P#${prediction.predictedAtTs}`, ...prediction } }));
    },

    async latestPrediction(fieldId) {
      const items = await queryAll(
        {
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :p)',
          ExpressionAttributeValues: { ':pk': fieldPk(fieldId), ':p': 'P#' },
          ScanIndexForward: false,
        },
        1,
      );
      return items[0] ? PredictionSchema.parse(stripKeys(items[0])) : undefined;
    },

    async claimAlert(fieldId, claimKey) {
      try {
        await doc.send(
          new PutCommand({
            TableName: table,
            Item: { PK: fieldPk(fieldId), SK: `CLAIM#${claimKey}`, ttl: Math.floor(Date.now() / 1000) + ALERT_CLAIM_TTL_SECONDS },
            ConditionExpression: 'attribute_not_exists(PK)',
          }),
        );
        return true;
      } catch (err) {
        if (err instanceof ConditionalCheckFailedException) return false;
        throw err;
      }
    },

    async releaseAlertClaim(fieldId, claimKey) {
      await doc.send(new DeleteCommand({ TableName: table, Key: { PK: fieldPk(fieldId), SK: `CLAIM#${claimKey}` } }));
    },

    async putAlert(alert) {
      await doc.send(new PutCommand({ TableName: table, Item: { PK: fieldPk(alert.fieldId), SK: `A#${alert.ts}`, ...alert } }));
    },

    async listAlerts(fieldId, limit) {
      const items = await queryAll(
        {
          KeyConditionExpression: 'PK = :pk AND begins_with(SK, :a)',
          ExpressionAttributeValues: { ':pk': fieldPk(fieldId), ':a': 'A#' },
          ScanIndexForward: false,
        },
        clampLimit(limit),
      );
      return items.map((i) => AlertSchema.parse(stripKeys(i)));
    },

    async getRiskState(fieldId) {
      const res = await doc.send(new GetCommand({ TableName: table, Key: { PK: fieldPk(fieldId), SK: RISK_STATE_SK } }));
      return res.Item ? (StoredRiskStateSchema.parse(stripKeys(res.Item)) as StoredRiskState) : undefined;
    },

    async putRiskState(fieldId, state) {
      await doc.send(new PutCommand({ TableName: table, Item: { PK: fieldPk(fieldId), SK: RISK_STATE_SK, ...state } }));
    },
  };
}
