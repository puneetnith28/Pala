/**
 * Verification metrics. Agreed before looking at results (see docs/evidence/METRICS.md):
 * - point error against the ERA5 night minimum: MAE, RMSE, bias (predicted - actual);
 * - event detection for fixed thresholds with full contingency counts;
 * - band coverage with its sample size.
 * Rates are null when their denominator is zero; counts are always reported beside them.
 */

/** Event thresholds fixed in advance (night minimum at or below, degrees C). */
export const EVENT_THRESHOLDS_C: readonly number[] = Object.freeze([4, 2, 0]);

export interface PointErrors {
  n: number;
  maeC: number | null;
  rmseC: number | null;
  biasC: number | null;
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

export function pointErrors(pairs: readonly { pred: number; actual: number }[]): PointErrors {
  const n = pairs.length;
  if (n === 0) return { n, maeC: null, rmseC: null, biasC: null };
  const d = pairs.map((p) => p.pred - p.actual);
  return {
    n,
    maeC: round3(d.reduce((s, x) => s + Math.abs(x), 0) / n),
    rmseC: round3(Math.sqrt(d.reduce((s, x) => s + x * x, 0) / n)),
    biasC: round3(d.reduce((s, x) => s + x, 0) / n),
  };
}

export interface EventScores {
  thresholdC: number;
  events: number;
  nonEvents: number;
  hits: number;
  misses: number;
  falseAlarms: number;
  correctNegatives: number;
  /** Probability of detection: hits / events. */
  pod: number | null;
  /** False alarm ratio: false alarms / (hits + false alarms). */
  far: number | null;
  /** Critical success index: hits / (hits + misses + false alarms). */
  csi: number | null;
}

const ratio = (num: number, den: number) => (den === 0 ? null : round3(num / den));

export function eventScores(pairs: readonly { pred: number; actual: number }[], thresholdC: number): EventScores {
  let hits = 0;
  let misses = 0;
  let falseAlarms = 0;
  let correctNegatives = 0;
  for (const { pred, actual } of pairs) {
    const observed = actual <= thresholdC;
    const forecast = pred <= thresholdC;
    if (observed && forecast) hits++;
    else if (observed) misses++;
    else if (forecast) falseAlarms++;
    else correctNegatives++;
  }
  return {
    thresholdC,
    events: hits + misses,
    nonEvents: falseAlarms + correctNegatives,
    hits,
    misses,
    falseAlarms,
    correctNegatives,
    pod: ratio(hits, hits + misses),
    far: ratio(falseAlarms, hits + falseAlarms),
    csi: ratio(hits, hits + misses + falseAlarms),
  };
}

export interface Coverage {
  n: number;
  covered: number;
  rate: number | null;
}

export function coverage(rows: readonly { low: number; high: number; actual: number }[]): Coverage {
  const covered = rows.filter((r) => r.actual >= r.low && r.actual <= r.high).length;
  return { n: rows.length, covered, rate: ratio(covered, rows.length) };
}
