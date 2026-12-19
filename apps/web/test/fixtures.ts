import type { AdvisoryView, Alert, ApiStatus, Prediction, StoredReading } from '../src/lib/api';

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

export function alert(over: Partial<Alert> = {}): Alert {
  return {
    fieldId: 'field-1',
    ts: '2026-12-18T16:00:00.000Z',
    severity: 'DANGER',
    headlineHi: 'आज रात पाला पड़ने का खतरा',
    bodyHi: 'सबसे कम तापमान लगभग 1.2°C।',
    headlineEn: 'Frost danger tonight',
    bodyEn: 'Lowest about 1.2°C.',
    advisoryIds: ['potato-smoke'],
    predictionInputsHash: 'abc',
    delivery: 'dry-run',
    evening: '2026-12-18',
    ...over,
  };
}

export const ADVISORIES: AdvisoryView[] = [
  {
    id: 'potato-smoke',
    actionEn: 'Make smoke at 3-4 places around the potato field and give a light irrigation.',
    actionHi: 'आलू के खेत के चारों ओर 3-4 जगह धुआँ करें और हल्की सिंचाई करें।',
    region: 'Western Uttar Pradesh',
    source: { title: 'Agromet Advisory', publisher: 'ICAR-CRIDA', date: '2025-12-20', section: 'Potato', url: 'https://example.org/advisory' },
    verification: { quoteMatched: true, humanReviewed: false, checkedOn: '2026-12-15' },
    caveats: 'Regional bulletin.',
  },
];
