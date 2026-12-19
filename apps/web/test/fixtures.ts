import type { ApiStatus, Prediction, StoredReading } from '../src/lib/api';

export const SUNSET = '2026-12-18T11:51:00.000Z';
export const SUNRISE = '2026-12-19T01:26:00.000Z';

export function reading(ts: string, tempC: number, quality: StoredReading['quality'] = []): StoredReading {
  return { v: 1, deviceId: 'sim-farrukhabad', ts, seq: 0, tempC, rhPct: 90, heightCm: 50, fwVersion: 'sim-1', source: 'simulator', quality, receivedAt: ts };
}

export function prediction(over: Partial<Prediction> = {}): Prediction {
  return {
    fieldId: 'field-1',
    predictedAtTs: '2026-12-18T16:30:00.000Z',
    predictedMinC: 1.2,
    bandLowC: -0.3,
    bandHighC: 2.9,
    minAtTs: SUNRISE,
    modelId: 'M3',
    risk: 'DANGER',
    reasons: ['cooling curve fit'],
    degraded: false,
    inputsHash: 'f9b98adb40fec0f1',
    inputs: { readingCount: 270, hoursSinceSunset: 4.65, forecastAvailable: true, sunsetTs: SUNSET, sunriseTs: SUNRISE },
    ...over,
  };
}

export const THRESHOLDS: ApiStatus['thresholds'] = { watchC: 4, dangerC: 2, verified: false, source: 'UNVERIFIED placeholder' };

/** One reading a minute from sunset for `minutes`, cooling linearly from 13 C. */
export function night(minutes: number): StoredReading[] {
  const start = Date.parse(SUNSET);
  return Array.from({ length: minutes }, (_, i) => reading(new Date(start + i * 60_000).toISOString(), 13 - i * 0.03));
}
