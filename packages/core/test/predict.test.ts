import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadTrainedModels } from '../src/model/load-models';
import { type PredictInputs, predict } from '../src/model/predict';
import { thresholdsFor } from '../src/model/thresholds';
import { PredictionSchema } from '../src/types';
import { parseHourlyCsv } from '../src/weather/hourly-csv';
import { loadForecastFixture } from '../src/weather/forecast-source';
import { nightWindow } from '../src/sun';

const root = (p: string) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));
const models = loadTrainedModels(root('models'));
const potato = thresholdsFor('potato');
const night = nightWindow('2017-01-11', 27.39, 79.58);
const era5 = parseHourlyCsv(readFileSync(root('data/replays/farrukhabad/2017-01-11.csv'), 'utf8'));
const forecast = loadForecastFixture(root('data/fixtures/forecast-farrukhabad-2017-01-11.json')).hours;

function inputsAt(hoursAfterSunset: number, over: Partial<PredictInputs> = {}): PredictInputs {
  const nowMs = Date.parse(night.sunsetTs) + hoursAfterSunset * 3_600_000;
  const readings = era5
    .filter((r) => Date.parse(r.ts) >= Date.parse(night.sunsetTs) - 1_800_000 && Date.parse(r.ts) <= nowMs)
    .map((r) => ({ ts: r.ts, tempC: r.tempC, rhPct: r.rhPct }));
  return { fieldId: 'field-1', nowTs: new Date(nowMs).toISOString(), sunsetTs: night.sunsetTs, sunriseTs: night.sunriseTs, readings, forecast, thresholds: potato, models, ...over };
}

describe('predict on a real replayed night (ERA5 stand-in for the probe, archived forecast)', () => {
  it('returns a schema-valid prediction with a band that contains the point estimate', () => {
    const p = predict(inputsAt(6));
    expect(PredictionSchema.safeParse(p).success).toBe(true);
    expect(p.bandLowC!).toBeLessThanOrEqual(p.predictedMinC!);
    expect(p.bandHighC!).toBeGreaterThanOrEqual(p.predictedMinC!);
    expect(p.modelId).toBe('M3');
    expect(p.reasons[0]).toMatch(/forecast/); // the radiation-gate explanation always comes first
  });

  it('is deterministic: identical inputs give identical output and hash', () => {
    expect(predict(inputsAt(6))).toEqual(predict(inputsAt(6)));
    expect(predict(inputsAt(6)).inputsHash).not.toBe(predict(inputsAt(7)).inputsHash);
  });

  it('golden values stay stable across runs', () => {
    const golden = [2, 6, 10].map((h) => {
      const p = predict(inputsAt(h));
      return { h, predictedMinC: p.predictedMinC, bandLowC: p.bandLowC, bandHighC: p.bandHighC, risk: p.risk, modelId: p.modelId };
    });
    expect(golden).toMatchSnapshot();
  });

  it('never predicts above the latest probe reading and stays finite', () => {
    for (let h = 0; h <= 12; h++) {
      const inp = inputsAt(h);
      const p = predict(inp);
      expect(Number.isFinite(p.predictedMinC!)).toBe(true);
      const latest = inp.readings.at(-1)?.tempC;
      if (latest !== undefined) expect(p.predictedMinC!).toBeLessThanOrEqual(latest);
    }
  });
});

describe('predict degradation and safety', () => {
  it('returns UNKNOWN with an explicit reason when there is nothing to go on', () => {
    const p = predict(inputsAt(3, { readings: [], forecast: undefined }));
    expect(p).toMatchObject({ risk: 'UNKNOWN', predictedMinC: null, degraded: true });
    expect(PredictionSchema.safeParse(p).success).toBe(true);
  });

  it('works on probe data alone and marks the result degraded', () => {
    const p = predict(inputsAt(5, { forecast: undefined }));
    expect(p.predictedMinC).not.toBeNull();
    expect(p.degraded).toBe(true);
    expect(p.reasons.join(' ')).toMatch(/no forecast/);
  });

  it('works on the forecast alone before any probe data (regression from forecast values)', () => {
    const p = predict(inputsAt(0, { readings: [] }));
    expect(p.predictedMinC).not.toBeNull();
    expect(p.inputs.readingCount).toBe(0);
  });

  it('never reports DANGER on a cloudy night unless the probe has measured danger-level cold', () => {
    const cloudy = forecast.map((h) => ({ ...h, cloudPct: 90 }));
    const mild = inputsAt(4).readings.map((r) => ({ ...r, tempC: r.tempC - 4 })); // colder, but observed stays above 2 C
    const p = predict(inputsAt(4, { forecast: cloudy, readings: mild }));
    expect(p.details!.observedMinC!).toBeGreaterThan(potato.dangerC);
    expect(p.risk).not.toBe('DANGER');
    if (p.predictedMinC! <= potato.dangerC) expect(p.reasons.join(' ')).toMatch(/capped at WATCH/);
  });

  it('keeps DANGER on a cloudy night when the probe has already measured danger-level cold', () => {
    const cloudy = forecast.map((h) => ({ ...h, cloudPct: 90 }));
    const frozen = inputsAt(4).readings.map((r) => ({ ...r, tempC: r.tempC - 12 }));
    const p = predict(inputsAt(4, { forecast: cloudy, readings: frozen }));
    expect(p.details!.observedMinC!).toBeLessThanOrEqual(potato.dangerC);
    expect(p.risk).toBe('DANGER');
    expect(p.reasons.join(' ')).not.toMatch(/capped/);
  });

  it('flags unverified thresholds in the explanation', () => {
    expect(predict(inputsAt(6)).reasons.join(' ')).toMatch(/unverified/);
  });
});
