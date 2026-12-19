import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { dewPoint } from '../src/model/humidity';
import { loadTrainedModels } from '../src/model/load-models';
import { quantile } from '../src/model/m3';
import { DEFAULT_M2_CONFIG, createM2 } from '../src/model/m2';
import { type PredictInputs, despike, predict } from '../src/model/predict';
import { thresholdsFor } from '../src/model/thresholds';
import type { ContextForecastHour, ContextReading } from '../src/model/types';
import { PredictionSchema } from '../src/types';

/**
 * Property-style tests: many seeded random inputs, each checked against invariants that must
 * hold for every input. Seeds make any failure reproducible.
 */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const models = loadTrainedModels(fileURLToPath(new URL('../../../models', import.meta.url)));
const potato = thresholdsFor('potato');
const SUNSET = '2023-01-16T12:10:00.000Z';
const SUNRISE = '2023-01-17T01:33:00.000Z';
const H = 3_600_000;

/** A random night: cooling curve with noise, optional humidity, occasional spikes, random cutoff and forecast. */
function randomInputs(seed: number): PredictInputs {
  const r = rng(seed);
  const t0 = 4 + r() * 20;
  const tInf = t0 - 2 - r() * 18;
  const tau = 1 + r() * 10;
  const cutoffH = r() * 13;
  const everyMin = [1, 5, 10, 60][Math.floor(r() * 4)]!;
  const withRh = r() < 0.6;
  const readings: ContextReading[] = [];
  for (let m = 0; m <= cutoffH * 60; m += everyMin) {
    if (r() < 0.05) continue; // dropped samples
    const h = m / 60;
    const spike = r() < 0.02 ? (r() - 0.5) * 12 : 0;
    const tempC = Math.max(-35, Math.min(55, tInf + (t0 - tInf) * Math.exp(-h / tau) + (r() - 0.5) * 0.6 + spike));
    readings.push({ ts: new Date(Date.parse(SUNSET) + m * 60_000).toISOString(), tempC, rhPct: withRh ? 40 + r() * 60 : undefined });
  }
  const forecast: ContextForecastHour[] | undefined =
    r() < 0.7
      ? Array.from({ length: 16 }, (_, i) => ({
          ts: new Date(Date.parse('2023-01-16T12:00:00Z') + i * H).toISOString(),
          tempC: t0 - i * (r() * 1.2),
          dewC: r() < 0.9 ? tInf - r() * 5 : undefined,
          cloudPct: r() < 0.9 ? r() * 100 : undefined,
          windKmh: r() < 0.9 ? r() * 20 : undefined,
        }))
      : undefined;
  return { fieldId: 'prop', nowTs: new Date(Date.parse(SUNSET) + cutoffH * H).toISOString(), sunsetTs: SUNSET, sunriseTs: SUNRISE, readings, forecast, thresholds: potato, models };
}

const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);

describe('humidity properties', () => {
  it('dew point never exceeds air temperature for RH in [0, 100]', () => {
    const r = rng(42);
    for (let i = 0; i < 2000; i++) {
      const t = -30 + r() * 75;
      const rh = r() * 100;
      expect(dewPoint(t, rh)).toBeLessThanOrEqual(t);
    }
  });
});

describe('quantile properties', () => {
  it('is monotone in q and bounded by the data', () => {
    const r = rng(7);
    const xs = Array.from({ length: 50 }, () => r() * 10 - 5);
    let prev = Number.NEGATIVE_INFINITY;
    for (let q = 0; q <= 1.0001; q += 0.05) {
      const v = quantile(xs, Math.min(1, q));
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(quantile(xs, 0)).toBe(Math.min(...xs));
    expect(quantile(xs, 1)).toBe(Math.max(...xs));
  });
});

describe('prediction engine properties (300 random nights)', () => {
  it('always returns a schema-valid, finite prediction with an ordered band', () => {
    for (const seed of SEEDS) {
      const p = predict(randomInputs(seed));
      expect(PredictionSchema.safeParse(p).success, `seed ${seed}`).toBe(true);
      if (p.predictedMinC !== null) {
        expect(Number.isFinite(p.predictedMinC), `seed ${seed}`).toBe(true);
        expect(p.bandLowC!, `seed ${seed}`).toBeLessThanOrEqual(p.predictedMinC);
        expect(p.bandHighC!, `seed ${seed}`).toBeGreaterThanOrEqual(p.predictedMinC);
      }
    }
  });

  it('never predicts a minimum above the latest (de-spiked) reading', () => {
    for (const seed of SEEDS) {
      const inp = randomInputs(seed);
      const p = predict(inp);
      // Isolated spikes in dense data are deliberately ignored, so compare with the cleaned series.
      const latest = despike(inp.readings.filter((x) => x.ts <= inp.nowTs)).at(-1);
      if (latest && p.predictedMinC !== null) expect(p.predictedMinC, `seed ${seed}`).toBeLessThanOrEqual(Math.round(latest.tempC * 100) / 100 + 1e-9);
    }
  });

  it('is deterministic: the same inputs give identical outputs', () => {
    for (const seed of SEEDS.slice(0, 60)) expect(predict(randomInputs(seed))).toEqual(predict(randomInputs(seed)));
  });

  it('marks predictions without a forecast as degraded', () => {
    for (const seed of SEEDS) {
      const inp = randomInputs(seed);
      if (!inp.forecast) expect(predict(inp).degraded, `seed ${seed}`).toBe(true);
    }
  });
});

describe('cooling-curve properties', () => {
  it('never throws and stays within physical bounds on random input', () => {
    const m2 = createM2(DEFAULT_M2_CONFIG);
    for (const seed of SEEDS) {
      const inp = randomInputs(seed);
      const e = m2.estimate(inp);
      if (e.minC !== null) {
        const latest = inp.readings.at(-1)!.tempC;
        expect(e.minC, `seed ${seed}`).toBeLessThanOrEqual(latest);
        expect(e.minC, `seed ${seed}`).toBeGreaterThanOrEqual(latest - DEFAULT_M2_CONFIG.maxFurtherDropC - 1e-9);
      }
    }
  });
});
