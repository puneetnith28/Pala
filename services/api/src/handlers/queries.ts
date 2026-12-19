import { z } from 'zod';
import { DeviceIdSchema, UtcTimestampSchema, deviceHealth } from '@pala/core';
import { errorResult, json } from '../http/responses';
import type { Handler, HttpEvent } from '../http/types';
import { MAX_QUERY_LIMIT, type Repo } from '../repo/repo';

export interface QueryDeps {
  repo: Repo;
  defaultFieldId: string;
  now: () => Date;
}

const limitSchema = (fallback: number) => z.coerce.number().int().min(1).max(MAX_QUERY_LIMIT).default(fallback);
const FieldIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);

const WindowQuery = z
  .object({ deviceId: DeviceIdSchema, from: UtcTimestampSchema, to: UtcTimestampSchema, limit: limitSchema(500) })
  .refine((q) => q.from <= q.to, { message: 'from must not be after to', path: ['from'] });
const LatestQuery = z.object({ deviceId: DeviceIdSchema, limit: limitSchema(100) });
const FieldQuery = z.object({ fieldId: FieldIdSchema.optional(), limit: limitSchema(20) });

function parseQuery<T extends z.ZodType>(schema: T, event: HttpEvent): { ok: true; value: z.output<T> } | { ok: false; error: object } {
  const parsed = schema.safeParse(event.queryStringParameters ?? {});
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, error: z.flattenError(parsed.error) };
}

/** GET /readings?deviceId&from&to&limit: readings in an inclusive window, ascending. */
export function createGetReadingsHandler(deps: QueryDeps): Handler {
  return async (event) => {
    const q = parseQuery(WindowQuery, event);
    if (!q.ok) return errorResult(400, q.error);
    const items = await deps.repo.queryReadings(q.value.deviceId, q.value.from, q.value.to, q.value.limit);
    return json(200, { deviceId: q.value.deviceId, count: items.length, items });
  };
}

/** GET /readings/latest?deviceId&limit: newest N readings, ascending for charts. */
export function createGetLatestReadingsHandler(deps: QueryDeps): Handler {
  return async (event) => {
    const q = parseQuery(LatestQuery, event);
    if (!q.ok) return errorResult(400, q.error);
    const items = await deps.repo.latestReadings(q.value.deviceId, q.value.limit);
    return json(200, { deviceId: q.value.deviceId, count: items.length, items });
  };
}

/** GET /devices/{deviceId}/health: stale or ok, judged by wall time since the last request. */
export function createGetDeviceHealthHandler(deps: QueryDeps): Handler {
  return async (event) => {
    const id = DeviceIdSchema.safeParse(event.pathParameters?.deviceId);
    if (!id.success) return errorResult(400, 'invalid deviceId');
    const device = await deps.repo.getDevice(id.data);
    return json(200, { deviceId: id.data, fieldId: device?.fieldId, ...deviceHealth(device ?? {}, deps.now().toISOString()) });
  };
}

/** GET /predictions/latest?fieldId */
export function createGetLatestPredictionHandler(deps: QueryDeps): Handler {
  return async (event) => {
    const q = parseQuery(FieldQuery, event);
    if (!q.ok) return errorResult(400, q.error);
    const fieldId = q.value.fieldId ?? deps.defaultFieldId;
    const prediction = await deps.repo.latestPrediction(fieldId);
    return prediction ? json(200, prediction) : errorResult(404, `no prediction yet for field ${fieldId}`);
  };
}

/** GET /alerts?fieldId&limit: alert history, newest first. */
export function createGetAlertsHandler(deps: QueryDeps): Handler {
  return async (event) => {
    const q = parseQuery(FieldQuery, event);
    if (!q.ok) return errorResult(400, q.error);
    const fieldId = q.value.fieldId ?? deps.defaultFieldId;
    const items = await deps.repo.listAlerts(fieldId, q.value.limit);
    return json(200, { fieldId, count: items.length, items });
  };
}
