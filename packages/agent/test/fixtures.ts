import type { Prediction } from '@pala/core';
import type { AgentSnapshot } from '../src/tools';

/** A schema-valid prediction for agent tests (values are illustrative, not evidence). */
export function prediction(over: Partial<Prediction> = {}): Prediction {
  return {
    fieldId: 'field-1',
    predictedAtTs: '2026-12-19T16:30:00.000Z',
    predictedMinC: 1.2,
    bandLowC: 0.1,
    bandHighC: 2.6,
    minAtTs: '2026-12-20T00:40:00.000Z',
    modelId: 'M3',
    risk: 'DANGER',
    reasons: ['clear sky and calm wind forecast (cloud 2%, wind 3.0 km/h): radiation frost possible', 'likely range 0.1 to 2.6 C (fairly confident)'],
    degraded: false,
    inputsHash: 'aaaabbbbccccdddd',
    inputs: { readingCount: 280, hoursSinceSunset: 4.5, forecastAvailable: true, sunsetTs: '2026-12-19T12:00:00.000Z', sunriseTs: '2026-12-20T01:40:00.000Z' },
    details: { estimates: [], weightM2: 0.3, gate: 'radiation-like', observedMinC: 4.1, hoursToMin: 8.2, confirmedRisk: 'DANGER', thresholdsVerified: false },
    ...over,
  };
}

export function snapshot(over: Partial<AgentSnapshot> = {}): AgentSnapshot {
  return {
    field: { fieldId: 'field-1', siteName: 'Farrukhabad, Uttar Pradesh', crop: 'potato', advisoryRegion: 'Western Uttar Pradesh' },
    dataSource: 'SIMULATED',
    device: { status: 'ok', lastSeenTs: '2026-12-19T16:29:00.000Z' },
    prediction: prediction(),
    confirmedRisk: 'DANGER',
    thresholds: { watchC: 4, dangerC: 2, verified: false },
    ...over,
  };
}
