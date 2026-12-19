import type { QualityFlag } from './types';

/**
 * Device health and reading-quality rules (pure functions).
 * - Staleness uses WALL time since the last request was received, so an accelerated or
 *   historic replay is not mislabelled as offline.
 * - Late arrival uses DATA time: a reading older than the newest one already seen from the same
 *   device by more than a threshold arrived late (for example from an offline buffer).
 * - Spikes are flagged, never silently dropped, so they can be counted and shown.
 */

export const DEFAULT_STALE_AFTER_MIN = 5;
export const DEFAULT_LATE_AFTER_MIN = 10;
/** A jump larger than this between readings at most SPIKE_WINDOW_MIN apart is a spike. */
export const DEFAULT_SPIKE_JUMP_C = 3;
export const SPIKE_WINDOW_MIN = 10;

const MS_PER_MINUTE = 60_000;

export type DeviceStatus = 'ok' | 'stale' | 'never-seen';

export interface DeviceHealthInput {
  lastSeenTs?: string;
  lastReceivedAt?: string;
  fwVersion?: string;
  batteryV?: number;
}

export interface DeviceHealth {
  status: DeviceStatus;
  lastSeenTs?: string;
  lastReceivedAt?: string;
  /** Seconds of wall time since the last request was received. */
  secondsSinceReceived?: number;
  fwVersion?: string;
  batteryV?: number;
}

export function deviceHealth(
  device: DeviceHealthInput,
  wallNowIso: string,
  staleAfterMin: number = DEFAULT_STALE_AFTER_MIN,
): DeviceHealth {
  if (!device.lastReceivedAt) return { status: 'never-seen', fwVersion: device.fwVersion, batteryV: device.batteryV };
  const ageMs = Date.parse(wallNowIso) - Date.parse(device.lastReceivedAt);
  return {
    status: ageMs > staleAfterMin * MS_PER_MINUTE ? 'stale' : 'ok',
    lastSeenTs: device.lastSeenTs,
    lastReceivedAt: device.lastReceivedAt,
    secondsSinceReceived: Math.max(0, Math.round(ageMs / 1000)),
    fwVersion: device.fwVersion,
    batteryV: device.batteryV,
  };
}

export function isLateArrival(
  readingTs: string,
  newestSeenTs: string | undefined,
  lateAfterMin: number = DEFAULT_LATE_AFTER_MIN,
): boolean {
  if (!newestSeenTs) return false;
  return Date.parse(newestSeenTs) - Date.parse(readingTs) > lateAfterMin * MS_PER_MINUTE;
}

export interface TimedTemp {
  ts: string;
  tempC: number;
}

export function isSpike(
  previous: TimedTemp | undefined,
  current: TimedTemp,
  maxJumpC: number = DEFAULT_SPIKE_JUMP_C,
): boolean {
  if (!previous) return false;
  const gapMin = Math.abs(Date.parse(current.ts) - Date.parse(previous.ts)) / MS_PER_MINUTE;
  if (gapMin > SPIKE_WINDOW_MIN) return false;
  return Math.abs(current.tempC - previous.tempC) > maxJumpC;
}

/**
 * Wall-clock delivery delay, meaningful only for a real sensor whose timestamps come from an
 * NTP-synced clock (simulated and replayed timelines are independent of the wall clock).
 */
export function isDelayedDelivery(
  readingTs: string,
  receivedAt: string,
  lateAfterMin: number = DEFAULT_LATE_AFTER_MIN,
): boolean {
  return Date.parse(receivedAt) - Date.parse(readingTs) > lateAfterMin * MS_PER_MINUTE;
}

/** Quality flags the ingest layer adds to a reading, merged with flags the sender supplied. */
export function deriveQualityFlags(args: {
  existing: readonly QualityFlag[];
  reading: TimedTemp;
  previous?: TimedTemp;
  newestSeenTs?: string;
  /** For `source=sensor` only: wall-clock receive time, to catch in-order buffered flushes. */
  sensorReceivedAt?: string;
}): QualityFlag[] {
  const flags = new Set<QualityFlag>(args.existing);
  if (isSpike(args.previous, args.reading)) flags.add('spike');
  const outOfOrder = isLateArrival(args.reading.ts, args.newestSeenTs);
  const delayed = args.sensorReceivedAt !== undefined && isDelayedDelivery(args.reading.ts, args.sensorReceivedAt);
  if (outOfOrder || delayed) flags.add('lateArrival');
  return [...flags];
}
