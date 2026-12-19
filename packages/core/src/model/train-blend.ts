import type { NightRow } from '../data/nights';
import { cutoffContext, perfectPrognosis } from './harness';
import { createM1, type M1Params } from './m1';
import { type CoolingShape, DEFAULT_M2_CONFIG, createM2 } from './m2';
import { type Bands, type BlendParams, blend, learnBands } from './m3';
import type { SeriesPoint } from './series';
import { assertTrainOnly } from './split';
import type { ModelEstimate } from './types';

/**
 * Tunes the M3 blend and the M2 shape on TRAINING winters by grid search over the partial-night
 * harness, then learns the band from the resulting residuals.
 */

type TrainNight = NightRow & { series: SeriesPoint[] };

interface CachedCase {
  hours: number;
  actual: number;
  m1: ModelEstimate;
  m2: Record<CoolingShape, ModelEstimate>;
}

const GRID = {
  startH: [0.5, 1, 1.5, 2],
  rampH: [2, 3, 4, 6, 8],
  wMax: [0.5, 0.6, 0.7, 0.8, 0.9],
  rmseScaleC: [0.5],
};

export interface BlendTraining {
  shape: CoolingShape;
  params: BlendParams;
  bands: Bands;
  trainMaeC: number;
  maeByHour: { hour: number; m1: number | null; m2: number | null; m3: number | null; n: number }[];
  cases: number;
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function trainBlend(nights: readonly TrainNight[], m1Params: M1Params, cutoffs: readonly number[]): BlendTraining {
  assertTrainOnly(nights, 'trainBlend');
  const m1 = createM1(m1Params);
  const m2 = {
    exp: createM2({ ...DEFAULT_M2_CONFIG, shape: 'exp' }, (ctx) => ctx.forecast?.[0]?.dewC),
    sqrt: createM2({ ...DEFAULT_M2_CONFIG, shape: 'sqrt' }, (ctx) => ctx.forecast?.[0]?.dewC),
  };

  const cases: CachedCase[] = [];
  for (const night of nights) {
    const forecast = perfectPrognosis(night.series);
    for (const cutoffH of cutoffs) {
      const ctx = cutoffContext(night, cutoffH, forecast);
      if (!ctx) continue;
      cases.push({ hours: cutoffH, actual: night.tMinC, m1: m1.estimate(ctx), m2: { exp: m2.exp.estimate(ctx), sqrt: m2.sqrt.estimate(ctx) } });
    }
  }

  const maeFor = (shape: CoolingShape, p: BlendParams) => mean(cases.map((c) => Math.abs((blend(c.m1, c.m2[shape], c.hours, p).minC ?? c.actual) - c.actual)));

  let best: { shape: CoolingShape; params: BlendParams; mae: number } | undefined;
  for (const shape of ['exp', 'sqrt'] as const)
    for (const startH of GRID.startH)
      for (const rampH of GRID.rampH)
        for (const wMax of GRID.wMax)
          for (const rmseScaleC of GRID.rmseScaleC) {
            const params = { startH, rampH, wMax, rmseScaleC };
            const mae = maeFor(shape, params);
            if (!best || mae < best.mae - 1e-12) best = { shape, params, mae };
          }
  const chosen = best!;

  const residuals = cases.flatMap((c) => {
    const p = blend(c.m1, c.m2[chosen.shape], c.hours, chosen.params).minC;
    return p === null ? [] : [{ hour: c.hours, residual: c.actual - p }];
  });

  const hours = [...new Set(cases.map((c) => c.hours))].sort((a, b) => a - b);
  const maeByHour = hours.map((hour) => {
    const at = cases.filter((c) => c.hours === hour);
    const err = (e: (c: CachedCase) => number | null) => {
      const v = at.flatMap((c) => {
        const p = e(c);
        return p === null ? [] : [Math.abs(p - c.actual)];
      });
      return v.length ? round3(mean(v)) : null; // null (not NaN) so files and memory agree
    };
    return {
      hour,
      m1: err((c) => c.m1.minC),
      m2: err((c) => c.m2[chosen.shape].minC),
      m3: err((c) => blend(c.m1, c.m2[chosen.shape], c.hours, chosen.params).minC),
      n: at.length,
    };
  });

  return { shape: chosen.shape, params: chosen.params, bands: learnBands(residuals), trainMaeC: round3(chosen.mae), maeByHour, cases: cases.length };
}
