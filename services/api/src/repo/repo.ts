import type { Alert, Device, Prediction, Reading, RiskTrackerState } from '@pala/core';

/** Risk hysteresis state for one field, scoped to one night (IST evening date). */
export type StoredRiskState = RiskTrackerState & { evening: string; updatedTs: string };

/** A reading as stored: the validated payload plus the wall-clock time the API received it. */
export type StoredReading = Reading & { receivedAt: string };

export interface DeviceSeen {
  deviceId: string;
  ts: string;
  receivedAt: string;
  fwVersion: string;
  heightCm: number;
  /** Field assigned to a device the first time it is seen. */
  defaultFieldId: string;
}

/** Upper bound on items any single query returns. */
export const MAX_QUERY_LIMIT = 2000;

/**
 * Storage port. Services depend on this interface only; the in-memory and DynamoDB
 * implementations must pass the same contract test suite.
 */
export interface Repo {
  /** Stores a reading once per `deviceId#ts`. Returns false when it already existed. */
  putReadingIdempotent(reading: StoredReading): Promise<boolean>;
  /** Readings with `fromTs <= ts <= toTs`, ascending, at most `limit`. */
  queryReadings(deviceId: string, fromTs: string, toTs: string, limit: number): Promise<StoredReading[]>;
  /** The newest `limit` readings, returned in ascending time order. */
  latestReadings(deviceId: string, limit: number): Promise<StoredReading[]>;
  getDevice(deviceId: string): Promise<Device | undefined>;
  putDevice(device: Device): Promise<void>;
  /**
   * Records that a reading was received: `lastReceivedAt` always moves to `receivedAt`, while
   * `lastSeenTs` only moves forward in data time. Creates device metadata on first sight.
   */
  recordDeviceSeen(seen: DeviceSeen): Promise<void>;
  putPrediction(prediction: Prediction): Promise<void>;
  latestPrediction(fieldId: string): Promise<Prediction | undefined>;
  /**
   * Atomically claims the right to send one alert, identified by `claimKey` within a field.
   * Returns true for exactly one caller; every later or concurrent caller gets false. This
   * is what stops two overlapping runs (two Lambda containers) from sending the same alert.
   */
  claimAlert(fieldId: string, claimKey: string): Promise<boolean>;
  /** Gives a claim back after the send failed before it was recorded, so a later run may try. */
  releaseAlertClaim(fieldId: string, claimKey: string): Promise<void>;
  putAlert(alert: Alert): Promise<void>;
  /** Alerts newest first, at most `limit`. */
  listAlerts(fieldId: string, limit: number): Promise<Alert[]>;
  getRiskState(fieldId: string): Promise<StoredRiskState | undefined>;
  putRiskState(fieldId: string, state: StoredRiskState): Promise<void>;
}

export function clampLimit(limit: number): number {
  if (!Number.isFinite(limit)) return MAX_QUERY_LIMIT;
  return Math.min(MAX_QUERY_LIMIT, Math.max(1, Math.floor(limit)));
}
