import { z } from 'zod';
import { DEFAULT_RADIATION_THRESHOLDS, type NightRow, type RadiationThresholds } from '../data/nights';
import { dewPoint } from './humidity';
import { fitOls, predictLinear } from './ols';
import { assertTrainOnly } from './split';
import { HOUR_MS, type Model, type ModelContext, type ModelEstimate, unavailable } from './types';

/**
 * M1 empirical regression in the spirit of the FAO/UC Davis FFST approach (site-specific
 * equations for the night minimum from evening conditions):
 *   Tmin = c0 + c1 * T_sunset + c2 * Td_sunset + c3 * cloud_night + c4 * wind_night
 * Training uses ERA5 for all four features ("perfect prognosis" for cloud and wind); at
 * inference cloud and wind come from the forecast.
 */

export const M1_FEATURES = ['tSunsetC', 'dewSunsetC', 'cloudNightPct', 'windNightKmh'] as const;
/** Minimum cross-validated MAE improvement (C) needed to choose the more complex split variant. */
export const M1_SPLIT_MIN_GAIN_C = 0.02;
type FeatureVector = [number, number, number, number];

const Coefficients = z.array(z.number().finite()).length(M1_FEATURES.length + 1);
export const M1ParamsSchema = z.object({
  variant: z.enum(['single', 'split']),
  all: Coefficients,
  radiation: Coefficients.optional(),
  other: Coefficients.optional(),
  /** Training means, used when the forecast is missing (prediction is then marked degraded). */
  featureMeans: z.object({ cloudNightPct: z.number(), windNightKmh: z.number() }),
  thresholds: z.object({ clearMaxCloudPct: z.number(), calmMaxWindKmh: z.number() }),
  cv: z.object({ singleMaeC: z.number(), splitMaeC: z.number(), folds: z.number().int() }),
  trainMaeC: z.number(),
  nights: z.number().int(),
});
export type M1Params = z.output<typeof M1ParamsSchema>;

const featuresOf = (n: Pick<NightRow, (typeof M1_FEATURES)[number]>): FeatureVector => [n.tSunsetC, n.dewSunsetC, n.cloudNightPct, n.windNightKmh];
const mae = (pairs: readonly [number, number][]) => pairs.reduce((s, [p, a]) => s + Math.abs(p - a), 0) / Math.max(1, pairs.length);
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

function fit(nights: readonly NightRow[]): number[] {
  return fitOls(nights.map(featuresOf), nights.map((n) => n.tMinC)).map(round4);
}

/** Split variant: separate equations for radiation-like and other nights (falls back to `all`). */
function fitSplit(nights: readonly NightRow[]) {
  const rad = nights.filter((n) => n.radiationLike);
  const other = nights.filter((n) => !n.radiationLike);
  const enough = (xs: readonly NightRow[]) => xs.length >= 30;
  return { all: fit(nights), radiation: enough(rad) ? fit(rad) : undefined, other: enough(other) ? fit(other) : undefined };
}

function predictSplit(p: { all: number[]; radiation?: number[]; other?: number[] }, x: FeatureVector, radiationLike: boolean): number {
  const beta = (radiationLike ? p.radiation : p.other) ?? p.all;
  return predictLinear(beta, x);
}

/** Trains both variants, chooses by leave-one-winter-out CV on training winters only. */
export function trainM1(nights: readonly NightRow[], thresholds: RadiationThresholds = DEFAULT_RADIATION_THRESHOLDS): M1Params {
  assertTrainOnly(nights, 'trainM1');
  const winters = [...new Set(nights.map((n) => n.winter))].sort();
  const single: [number, number][] = [];
  const split: [number, number][] = [];
  for (const held of winters) {
    const fold = nights.filter((n) => n.winter !== held);
    const test = nights.filter((n) => n.winter === held);
    const s = fit(fold);
    const sp = fitSplit(fold);
    for (const n of test) {
      single.push([predictLinear(s, featuresOf(n)), n.tMinC]);
      split.push([predictSplit(sp, featuresOf(n), n.radiationLike), n.tMinC]);
    }
  }
  const singleMae = mae(single);
  const splitMae = mae(split);
  // Prefer the simpler single equation unless the split variant is clearly better.
  const variant = singleMae - splitMae >= M1_SPLIT_MIN_GAIN_C ? 'split' : 'single';
  const full = fitSplit(nights);
  const inSample: [number, number][] = nights.map((n) => [
    variant === 'split' ? predictSplit(full, featuresOf(n), n.radiationLike) : predictLinear(full.all, featuresOf(n)),
    n.tMinC,
  ]);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return {
    variant,
    all: full.all,
    radiation: variant === 'split' ? full.radiation : undefined,
    other: variant === 'split' ? full.other : undefined,
    featureMeans: { cloudNightPct: round4(mean(nights.map((n) => n.cloudNightPct))), windNightKmh: round4(mean(nights.map((n) => n.windNightKmh))) },
    thresholds,
    cv: { singleMaeC: round4(singleMae), splitMaeC: round4(splitMae), folds: winters.length },
    trainMaeC: round4(mae(inSample)),
    nights: nights.length,
  };
}

/** Value at the sample nearest to `targetMs` within `toleranceMs`, if any. */
function nearest<T extends { ts: string }>(xs: readonly T[], targetMs: number, toleranceMs: number): T | undefined {
  let best: T | undefined;
  let bestGap = Number.POSITIVE_INFINITY;
  for (const x of xs) {
    const gap = Math.abs(Date.parse(x.ts) - targetMs);
    if (gap < bestGap) [best, bestGap] = [x, gap];
  }
  return bestGap <= toleranceMs ? best : undefined;
}

export function createM1(params: M1Params): Model {
  return {
    id: 'M1',
    estimate(ctx: ModelContext): ModelEstimate {
      const sunset = Date.parse(ctx.sunsetTs);
      const sunrise = Date.parse(ctx.sunriseTs);
      const sensorAtSunset = nearest(ctx.readings, sunset, HOUR_MS / 2);
      const forecastAtSunset = nearest(ctx.forecast ?? [], sunset, HOUR_MS);
      const tSunset = sensorAtSunset?.tempC ?? forecastAtSunset?.tempC;
      if (tSunset === undefined) return unavailable('M1', 'no temperature at sunset from the probe or the forecast');
      const dew = sensorAtSunset?.rhPct !== undefined ? dewPoint(sensorAtSunset.tempC, sensorAtSunset.rhPct) : forecastAtSunset?.dewC;
      if (dew === undefined) return unavailable('M1', 'no dew point at sunset (no probe humidity, no forecast)');

      const night = (ctx.forecast ?? []).filter((h) => Date.parse(h.ts) >= sunset && Date.parse(h.ts) <= sunrise);
      const clouds = night.map((h) => h.cloudPct).filter((v): v is number => v !== undefined);
      const winds = night.map((h) => h.windKmh).filter((v): v is number => v !== undefined);
      const degraded = clouds.length === 0 || winds.length === 0;
      const cloud = degraded ? params.featureMeans.cloudNightPct : clouds.reduce((a, b) => a + b, 0) / clouds.length;
      const wind = degraded ? params.featureMeans.windNightKmh : winds.reduce((a, b) => a + b, 0) / winds.length;
      const radiationLike = cloud <= params.thresholds.clearMaxCloudPct && wind <= params.thresholds.calmMaxWindKmh;
      const x: FeatureVector = [tSunset, dew, cloud, wind];
      const minC = params.variant === 'split' ? predictSplit(params as { all: number[]; radiation?: number[]; other?: number[] }, x, radiationLike) : predictLinear(params.all, x);

      return {
        modelId: 'M1',
        minC,
        minAtTs: ctx.sunriseTs,
        reasons: [
          `temperature at sunset ${tSunset.toFixed(1)} C (${sensorAtSunset ? 'probe' : 'forecast'})`,
          `dew point at sunset ${dew.toFixed(1)} C`,
          degraded ? 'no cloud or wind forecast: typical values used (degraded)' : `forecast night cloud ${cloud.toFixed(0)}% and wind ${wind.toFixed(1)} km/h`,
        ],
        diagnostics: { degraded: degraded ? 1 : 0, radiationLike: radiationLike ? 1 : 0 },
      };
    },
  };
}
