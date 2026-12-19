import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadTrainedModels } from '../src/model/load-models';
import { type PredictInputs, despike, predict } from '../src/model/predict';
import { thresholdsFor } from '../src/model/thresholds';
import { PredictionSchema } from '../src/types';
import { loadForecastFixture } from '../src/weather/forecast-source';
import { nightWindow } from '../src/sun';

/**
 * Failure-mode drills (docs/evidence/drills.md). Each case must return a schema-valid prediction
 * with an explicit degraded reason, or a clear UNKNOWN state, never a confident number from
 * nonsense input.
 */
const root = (p: string) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));
const models = loadTrainedModels(root('models'));
const potato = thresholdsFor('potato');
const night = nightWindow('2017-01-11', 27.39, 79.58);
const forecast = loadForecastFixture(root('data/fixtures/forecast-farrukhabad-2017-01-11.json')).hours;
const MIN = 60_000;

/** A clean, dense one-minute probe series following a frost-like cooling curve. */
function denseReadings(minutes: number, withRh = true) {
  return Array.from({ length: minutes + 1 }, (_, m) => ({
    ts: new Date(Date.parse(night.sunsetTs) + m * MIN).toISOString(),
    tempC: 2 + 11 * Math.exp(-m / 60 / 4),
    rhPct: withRh ? 60 + m / 30 : undefined,
  }));
}

const at = (minutesAfterSunset: number, over: Partial<PredictInputs> = {}): PredictInputs => ({
  fieldId: 'drill',
  nowTs: new Date(Date.parse(night.sunsetTs) + minutesAfterSunset * MIN).toISOString(),
  sunsetTs: night.sunsetTs,
  sunriseTs: night.sunriseTs,
  readings: denseReadings(minutesAfterSunset),
  forecast,
  thresholds: potato,
  models,
  ...over,
});

const valid = (p: ReturnType<typeof predict>) => expect(PredictionSchema.safeParse(p).success).toBe(true);

describe('failure-mode drills', () => {
  it('no humidity on the probe: uses the forecast dew point and still predicts', () => {
    const p = predict(at(240, { readings: denseReadings(240, false) }));
    valid(p);
    expect(p.predictedMinC).not.toBeNull();
    expect(p.reasons.join(' ')).toMatch(/dew point at sunset/);
  });

  it('no humidity and no forecast: falls back without inventing a dew point, marked degraded', () => {
    const p = predict(at(240, { readings: denseReadings(240, false), forecast: undefined }));
    valid(p);
    expect(p.degraded).toBe(true);
    expect(p.details!.estimates.find((e) => e.modelId === 'M1')!.minC).toBeNull();
  });

  it('sensor offline early: readings stop after 2 h, prediction at 6 h says the probe is silent', () => {
    const p = predict(at(360, { readings: denseReadings(120) }));
    valid(p);
    expect(p.degraded).toBe(true);
    expect(p.reasons.join(' ')).toMatch(/no probe reading for 4\.0 h/);
  });

  it('a single downward spike cannot fake measured danger-level cold', () => {
    const readings = denseReadings(240);
    const spiked = readings.map((r, i) => (i === 200 ? { ...r, tempC: -6 } : r));
    const cloudy = forecast.map((h) => ({ ...h, cloudPct: 90 }));
    const clean = predict(at(240, { readings, forecast: cloudy }));
    const withSpike = predict(at(240, { readings: spiked, forecast: cloudy }));
    expect(withSpike.details!.observedMinC).toBe(clean.details!.observedMinC);
    expect(withSpike.risk).toBe(clean.risk);
  });

  it('a spike as the very latest reading does not drag the estimate down', () => {
    const readings = denseReadings(240);
    const lastSpike = readings.map((r, i) => (i === readings.length - 1 ? { ...r, tempC: r.tempC - 8 } : r));
    expect(predict(at(240, { readings: lastSpike })).predictedMinC).toBe(predict(at(240, { readings })).predictedMinC);
  });

  it('too-short window: 20 minutes after sunset, the cooling curve abstains and the regression answers', () => {
    const p = predict(at(20));
    valid(p);
    expect(p.details!.estimates.find((e) => e.modelId === 'M2')!.minC).toBeNull();
    expect(p.predictedMinC).not.toBeNull();
  });

  it('after sunrise: an explicit UNKNOWN, never a stale number', () => {
    const p = predict(at(900, { readings: denseReadings(820) }));
    valid(p);
    expect(p).toMatchObject({ risk: 'UNKNOWN', predictedMinC: null, degraded: true });
    expect(p.reasons[0]).toMatch(/night has ended/);
  });

  it('forecast unavailable: still predicts from the probe, marked degraded with the reason', () => {
    const p = predict(at(300, { forecast: undefined }));
    valid(p);
    expect(p.degraded).toBe(true);
    expect(p.reasons.join(' ')).toMatch(/no forecast/);
  });

  it('nothing at all: UNKNOWN with a plain explanation', () => {
    const p = predict(at(300, { readings: [], forecast: undefined }));
    expect(p).toMatchObject({ risk: 'UNKNOWN', predictedMinC: null });
    expect(p.reasons[0]).toMatch(/not enough data/);
  });
});

describe('despike', () => {
  it('replaces isolated spikes in dense data and leaves sparse or smooth data untouched', () => {
    const dense = denseReadings(10).map((r, i) => (i === 5 ? { ...r, tempC: r.tempC + 6 } : r));
    expect(despike(dense)[5]!.tempC).toBeCloseTo(denseReadings(10)[4]!.tempC, 6);
    const hourly = [0, 1, 2].map((h) => ({ ts: new Date(Date.parse(night.sunsetTs) + h * 3_600_000).toISOString(), tempC: 13 - h * 4 }));
    expect(despike(hourly)).toEqual(hourly); // fast but genuine hourly cooling is kept
    const smooth = denseReadings(30);
    expect(despike(smooth)).toEqual(smooth);
  });
});
