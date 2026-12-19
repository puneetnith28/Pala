import { nelderMead } from './nelder-mead';
import { HOUR_MS, type Model, type ModelContext, type ModelEstimate, type ContextReading, hoursSinceSunset, unavailable } from './types';

/**
 * M2 cooling-curve extrapolation: fit the probe's own readings since sunset and extrapolate to
 * sunrise. Two shapes, both modelling choices rather than physical laws:
 *   exp:  T(t) = Tinf + (T0 - Tinf) * exp(-t / tau)
 *   sqrt: T(t) = T0 - k * sqrt(t)            (Brunt-type nocturnal cooling)
 * The shape is chosen by backtest error on training winters, not by belief.
 */

export type CoolingShape = 'exp' | 'sqrt';

export interface M2Config {
  shape: CoolingShape;
  /** Minimum data before the fit is trusted. */
  minPoints: number;
  minHours: number;
  /** The extrapolated minimum may not fall more than this below the sunset dew point. */
  dewMarginC: number;
  /** Without a dew point, the minimum may not fall more than this below the latest reading. */
  maxFurtherDropC: number;
  /** Bounds for the exponential time constant (hours). */
  tauMinH: number;
  tauMaxH: number;
}

export const DEFAULT_M2_CONFIG: M2Config = { shape: 'exp', minPoints: 3, minHours: 1, dewMarginC: 4, maxFurtherDropC: 12, tauMinH: 0.5, tauMaxH: 30 };

/** Points as (hours since sunset, temperature), averaged into bins to tame noise and cost. */
export function binReadings(readings: readonly ContextReading[], sunsetTs: string, binMinutes = 10): { t: number; y: number }[] {
  const sunset = Date.parse(sunsetTs);
  const bins = new Map<number, { sumT: number; sumY: number; n: number }>();
  for (const r of readings) {
    const tH = (Date.parse(r.ts) - sunset) / HOUR_MS;
    if (tH < -0.01) continue;
    const key = Math.floor((tH * 60) / binMinutes);
    const b = bins.get(key) ?? { sumT: 0, sumY: 0, n: 0 };
    bins.set(key, { sumT: b.sumT + Math.max(0, tH), sumY: b.sumY + r.tempC, n: b.n + 1 });
  }
  return [...bins.entries()].sort(([a], [b]) => a - b).map(([, b]) => ({ t: b.sumT / b.n, y: b.sumY / b.n }));
}

export interface CurveFit {
  shape: CoolingShape;
  at: (tH: number) => number;
  rmse: number;
  params: Record<string, number>;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function fitExp(points: readonly { t: number; y: number }[], cfg: M2Config): CurveFit {
  const first = points[0]!.y;
  const last = points.at(-1)!.y;
  const bounded = ([t0, tInf, tau]: readonly number[]) => [clamp(t0!, first - 5, first + 5), clamp(tInf!, last - 25, first), clamp(tau!, cfg.tauMinH, cfg.tauMaxH)] as const;
  const sse = (p: readonly number[]) => {
    const [t0, tInf, tau] = bounded(p);
    return points.reduce((s, { t, y }) => s + (tInf + (t0 - tInf) * Math.exp(-t / tau) - y) ** 2, 0);
  };
  const { x } = nelderMead(sse, [first, last - 3, 4], { step: [0.5, 2, 2], maxIterations: 600 });
  const [t0, tInf, tau] = bounded(x);
  return {
    shape: 'exp',
    at: (tH) => tInf + (t0 - tInf) * Math.exp(-tH / tau),
    rmse: Math.sqrt(sse(x) / points.length),
    params: { t0, tInf, tauH: tau },
  };
}

export function fitSqrt(points: readonly { t: number; y: number }[]): CurveFit {
  const xs = points.map((p) => Math.sqrt(p.t));
  const n = points.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = points.reduce((a, p) => a + p.y, 0) / n;
  const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  const sxy = xs.reduce((s, x, i) => s + (x - mx) * (points[i]!.y - my), 0);
  const k = sxx > 0 ? Math.max(0, -sxy / sxx) : 0;
  const t0 = my + k * mx;
  const at = (tH: number) => t0 - k * Math.sqrt(Math.max(0, tH));
  const rmse = Math.sqrt(points.reduce((s, p) => s + (at(p.t) - p.y) ** 2, 0) / n);
  return { shape: 'sqrt', at, rmse, params: { t0, k } };
}

export function createM2(cfg: M2Config = DEFAULT_M2_CONFIG, sunsetDewC?: (ctx: ModelContext) => number | undefined): Model {
  return {
    id: 'M2',
    estimate(ctx: ModelContext): ModelEstimate {
      const points = binReadings(ctx.readings, ctx.sunsetTs);
      const spanH = points.length > 1 ? points.at(-1)!.t - points[0]!.t : 0;
      if (points.length < cfg.minPoints || spanH < cfg.minHours) {
        return unavailable('M2', `cooling curve needs at least ${cfg.minHours} h and ${cfg.minPoints} points since sunset (have ${spanH.toFixed(1)} h)`);
      }
      const fit = cfg.shape === 'exp' ? fitExp(points, cfg) : fitSqrt(points);
      const nowH = Math.max(hoursSinceSunset(ctx), points.at(-1)!.t);
      const sunriseH = (Date.parse(ctx.sunriseTs) - Date.parse(ctx.sunsetTs)) / HOUR_MS;
      // Both shapes are monotone, so the minimum over [now, sunrise] is at one of the ends.
      const raw = Math.min(fit.at(nowH), fit.at(sunriseH));
      const latest = ctx.readings.at(-1)!.tempC;
      const dew = sunsetDewC?.(ctx);
      const floor = dew !== undefined ? dew - cfg.dewMarginC : latest - cfg.maxFurtherDropC;
      const minC = clamp(raw, floor, latest);
      const clamped = minC !== raw;
      const atSunrise = fit.at(sunriseH) <= fit.at(nowH);
      return {
        modelId: 'M2',
        minC,
        minAtTs: atSunrise ? ctx.sunriseTs : ctx.nowTs,
        reasons: [
          `cooling ${(points[0]!.y - latest).toFixed(1)} C in ${spanH.toFixed(1)} h since sunset`,
          `${fit.shape === 'exp' ? 'exponential' : 'square-root'} cooling curve fit error ${fit.rmse.toFixed(2)} C`,
          ...(clamped ? ['extrapolation limited to a physically plausible range'] : []),
        ],
        diagnostics: { rmseC: fit.rmse, points: points.length, spanH, clamped: clamped ? 1 : 0, ...fit.params },
      };
    },
  };
}
