import { z } from 'zod';
import {
  ReadingSchema,
  authenticateDevice,
  deriveQualityFlags,
  type Logger,
  type QualityFlag,
  type Reading,
} from '@pala/core';
import type { Repo, StoredReading } from '../repo/repo';

/** Real sensors may be at most this far ahead of the server clock (NTP drift, request latency). */
export const MAX_SENSOR_CLOCK_SKEW_MS = 5 * 60_000;
/** Look-back window for the previous reading used in spike detection. */
const SPIKE_LOOKBACK_MS = 10 * 60_000;

export interface IngestDeps {
  repo: Repo;
  deviceKeys: ReadonlyMap<string, string>;
  defaultFieldId: string;
  now: () => Date;
  log: Logger;
  /** Called after a new reading is stored (for example to drive the data-time scheduler). */
  onStored?: (reading: StoredReading) => void;
}

export type IngestOutcome =
  | { kind: 'stored'; reading: StoredReading }
  | { kind: 'duplicate'; deviceId: string; ts: string }
  | { kind: 'unauthorized' }
  | { kind: 'invalid'; error: string | object };

const round2 = (n: number): number => Math.round(n * 100) / 100;

function applyCalibration(reading: Reading, offsetC: number): Reading {
  if (reading.source !== 'sensor' || offsetC === 0) return reading;
  const quality: QualityFlag[] = reading.quality.includes('calibrated') ? reading.quality : [...reading.quality, 'calibrated'];
  return { ...reading, tempC: round2(reading.tempC + offsetC), quality };
}

/**
 * Validates, authenticates and stores one reading. Pure business logic: no HTTP types.
 * Order matters: the key is checked before the payload is inspected, so unauthenticated callers
 * learn nothing about validation rules.
 */
export async function ingestReading(deps: IngestDeps, apiKey: string | undefined, body: unknown): Promise<IngestOutcome> {
  const auth = authenticateDevice(deps.deviceKeys, apiKey);
  if (!auth.ok) return { kind: 'unauthorized' };

  const parsed = ReadingSchema.safeParse(body);
  if (!parsed.success) return { kind: 'invalid', error: z.flattenError(parsed.error) };
  const incoming = parsed.data;
  if (incoming.deviceId !== auth.deviceId) {
    deps.log.warn('device key used for another device', { keyDevice: auth.deviceId, claimedDevice: incoming.deviceId });
    return { kind: 'unauthorized' };
  }

  const receivedAt = deps.now().toISOString();
  if (incoming.source === 'sensor' && Date.parse(incoming.ts) - Date.parse(receivedAt) > MAX_SENSOR_CLOCK_SKEW_MS) {
    return { kind: 'invalid', error: 'timestamp is in the future; check the device clock (NTP)' };
  }

  const device = await deps.repo.getDevice(incoming.deviceId);
  const reading = applyCalibration(incoming, device?.calibrationOffsetC ?? 0);
  const lookbackFrom = new Date(Date.parse(reading.ts) - SPIKE_LOOKBACK_MS).toISOString();
  const justBefore = new Date(Date.parse(reading.ts) - 1).toISOString();
  const previous = (await deps.repo.queryReadings(reading.deviceId, lookbackFrom, justBefore, 2000)).at(-1);

  const quality = deriveQualityFlags({
    existing: reading.quality,
    reading: { ts: reading.ts, tempC: reading.tempC },
    previous: previous ? { ts: previous.ts, tempC: previous.tempC } : undefined,
    newestSeenTs: device?.lastSeenTs,
    sensorReceivedAt: reading.source === 'sensor' ? receivedAt : undefined,
  });
  const stored: StoredReading = { ...reading, quality, receivedAt };

  const created = await deps.repo.putReadingIdempotent(stored);
  await deps.repo.recordDeviceSeen({
    deviceId: stored.deviceId,
    ts: stored.ts,
    receivedAt,
    fwVersion: stored.fwVersion,
    heightCm: stored.heightCm,
    defaultFieldId: deps.defaultFieldId,
  });

  if (!created) return { kind: 'duplicate', deviceId: stored.deviceId, ts: stored.ts };
  deps.log.debug('reading stored', { deviceId: stored.deviceId, ts: stored.ts, source: stored.source, quality });
  deps.onStored?.(stored);
  return { kind: 'stored', reading: stored };
}
