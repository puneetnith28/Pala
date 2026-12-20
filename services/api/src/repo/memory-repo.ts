import type { Alert, Device, Prediction } from '@pala/core';
import { type DeviceSeen, type Repo, type StoredReading, type StoredRiskState, clampLimit } from './repo';

/**
 * In-memory repository with the same semantics as the DynamoDB one. Used for tests, the
 * Docker-free dev server and CI. Stored values are copied on the way in and out so callers
 * cannot mutate repository state.
 */
/** The in-memory repository, plus a reset used only by the local demo controller. */
export type MemoryRepo = Repo & { clear(): Promise<void> };

export function createMemoryRepo(): MemoryRepo {
  const readings = new Map<string, Map<string, StoredReading>>();
  const devices = new Map<string, Device>();
  const predictions = new Map<string, Map<string, Prediction>>();
  const alerts = new Map<string, Map<string, Alert>>();
  const riskStates = new Map<string, StoredRiskState>();
  const alertClaims = new Set<string>();

  const bucket = <T>(store: Map<string, Map<string, T>>, key: string): Map<string, T> => {
    const existing = store.get(key);
    if (existing) return existing;
    const created = new Map<string, T>();
    store.set(key, created);
    return created;
  };
  const sortedValues = <T>(m: Map<string, T> | undefined): T[] =>
    [...(m ?? new Map<string, T>()).entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
  const copy = <T>(v: T): T => structuredClone(v);

  return {
    async clear() {
      for (const store of [readings, devices, predictions, alerts, riskStates, alertClaims]) store.clear();
    },

    async putReadingIdempotent(reading) {
      const perDevice = bucket(readings, reading.deviceId);
      if (perDevice.has(reading.ts)) return false;
      perDevice.set(reading.ts, copy(reading));
      return true;
    },

    async queryReadings(deviceId, fromTs, toTs, limit) {
      return sortedValues(readings.get(deviceId))
        .filter((r) => r.ts >= fromTs && r.ts <= toTs)
        .slice(0, clampLimit(limit))
        .map(copy);
    },

    async latestReadings(deviceId, limit) {
      return sortedValues(readings.get(deviceId)).slice(-clampLimit(limit)).map(copy);
    },

    async getDevice(deviceId) {
      const d = devices.get(deviceId);
      return d ? copy(d) : undefined;
    },

    async putDevice(device) {
      devices.set(device.deviceId, copy(device));
    },

    async recordDeviceSeen(seen: DeviceSeen) {
      const current = devices.get(seen.deviceId);
      const lastSeenTs = current?.lastSeenTs && current.lastSeenTs > seen.ts ? current.lastSeenTs : seen.ts;
      devices.set(seen.deviceId, {
        deviceId: seen.deviceId,
        fieldId: current?.fieldId ?? seen.defaultFieldId,
        heightCm: current?.heightCm ?? seen.heightCm,
        calibrationOffsetC: current?.calibrationOffsetC ?? 0,
        fwVersion: seen.fwVersion,
        lastSeenTs,
        lastReceivedAt: seen.receivedAt,
      });
    },

    async putPrediction(prediction) {
      bucket(predictions, prediction.fieldId).set(prediction.predictedAtTs, copy(prediction));
    },

    async latestPrediction(fieldId) {
      const latest = sortedValues(predictions.get(fieldId)).at(-1);
      return latest ? copy(latest) : undefined;
    },

    async claimAlert(fieldId, claimKey) {
      const key = `${fieldId}\u0000${claimKey}`;
      if (alertClaims.has(key)) return false;
      alertClaims.add(key);
      return true;
    },

    async releaseAlertClaim(fieldId, claimKey) {
      alertClaims.delete(`${fieldId}\u0000${claimKey}`);
    },

    async putAlert(alert) {
      bucket(alerts, alert.fieldId).set(alert.ts, copy(alert));
    },

    async listAlerts(fieldId, limit) {
      return sortedValues(alerts.get(fieldId)).reverse().slice(0, clampLimit(limit)).map(copy);
    },

    async getRiskState(fieldId) {
      const s = riskStates.get(fieldId);
      return s ? copy(s) : undefined;
    },

    async putRiskState(fieldId, state) {
      riskStates.set(fieldId, copy(state));
    },
  };
}
