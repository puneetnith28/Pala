import { z } from 'zod';
import type { ModelEstimate } from './types';

/**
 * M3 blend: weight on the cooling curve (M2) grows with hours of probe data since sunset and
 * shrinks when the curve fits poorly; the regression (M1) always keeps at least (1 - wMax).
 * The band comes from empirical residual quantiles at the same hour after sunset (training
 * winters), never from a hand-picked width.
 */

export const BlendParamsSchema = z.object({
  /** Hours since sunset before M2 receives any weight. */
  startH: z.number().min(0),
  /** Hours over which the M2 weight ramps from 0 to wMax. */
  rampH: z.number().positive(),
  /** Maximum M2 weight; below 1 so the blend never ignores M1. */
  wMax: z.number().min(0).max(0.95),
  /** Fit RMSE (C) at which the M2 weight is halved. */
  rmseScaleC: z.number().positive(),
});
export type BlendParams = z.output<typeof BlendParamsSchema>;

export const BandsSchema = z.object({
  /** Quantile levels of the band (for example 0.1 and 0.9 for an 80% band). */
  lowerQ: z.number(),
  upperQ: z.number(),
  /** Residual (actual - predicted) quantiles per whole hour since sunset. */
  byHour: z.array(z.object({ hour: z.number().int(), low: z.number(), high: z.number(), n: z.number().int() })).min(1),
});
export type Bands = z.output<typeof BandsSchema>;

export function m2Weight(hours: number, m2RmseC: number, p: BlendParams): number {
  const ramp = Math.min(1, Math.max(0, (hours - p.startH) / p.rampH));
  const shrink = 1 / (1 + (m2RmseC / p.rmseScaleC) ** 2);
  return p.wMax * ramp * shrink;
}

/** Blends available estimates; falls back to whichever single model is available. */
export function blend(m1: ModelEstimate, m2: ModelEstimate, hours: number, p: BlendParams): ModelEstimate & { weightM2: number } {
  if (m1.minC === null && m2.minC === null) return { modelId: 'M3', minC: null, minAtTs: null, reasons: [...m1.reasons, ...m2.reasons], weightM2: 0 };
  if (m2.minC === null) return { ...m1, modelId: 'M3', reasons: [...m1.reasons, 'cooling curve not yet usable: regression only'], weightM2: 0 };
  if (m1.minC === null) return { ...m2, modelId: 'M3', reasons: [...m2.reasons, 'regression unavailable: cooling curve only'], weightM2: 1 };
  const w = m2Weight(hours, m2.diagnostics?.rmseC ?? Number.POSITIVE_INFINITY, p);
  return {
    modelId: 'M3',
    minC: w * m2.minC + (1 - w) * m1.minC,
    minAtTs: m2.minAtTs ?? m1.minAtTs,
    reasons: [...m1.reasons, ...m2.reasons, `blend: ${Math.round(w * 100)}% cooling curve, ${Math.round((1 - w) * 100)}% regression`],
    weightM2: w,
  };
}

/** Band edges for a prediction at `hours` after sunset, using the nearest trained hour. */
export function bandFor(bands: Bands, hours: number): { low: number; high: number } {
  const h = Math.max(0, Math.floor(hours));
  const nearest = bands.byHour.reduce((best, b) => (Math.abs(b.hour - h) < Math.abs(best.hour - h) ? b : best));
  return { low: nearest.low, high: nearest.high };
}

/** Empirical quantile (linear interpolation between order statistics). */
export function quantile(values: readonly number[], q: number): number {
  if (values.length === 0) throw new Error('quantile of an empty list');
  const s = [...values].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo]! + (s[hi]! - s[lo]!) * (pos - lo);
}

/** Learns band quantiles from (hour, residual) pairs; hours with too few samples are dropped. */
export function learnBands(residuals: readonly { hour: number; residual: number }[], lowerQ = 0.1, upperQ = 0.9, minSamples = 30): Bands {
  const byHour = new Map<number, number[]>();
  for (const r of residuals) byHour.set(r.hour, [...(byHour.get(r.hour) ?? []), r.residual]);
  const round3 = (n: number) => Math.round(n * 1000) / 1000;
  const rows = [...byHour.entries()]
    .filter(([, rs]) => rs.length >= minSamples)
    .sort(([a], [b]) => a - b)
    .map(([hour, rs]) => ({ hour, low: round3(quantile(rs, lowerQ)), high: round3(quantile(rs, upperQ)), n: rs.length }));
  if (rows.length === 0) throw new Error('not enough residuals to learn bands');
  return { lowerQ, upperQ, byHour: rows };
}
