import type { NightRow } from '../data/nights';
import { quantile } from '../model/m3';
import { type PointErrors, pointErrors } from './metrics';
import type { BacktestModel, BacktestProduct, BacktestRecord } from './run';

/** Error analysis helpers: worst nights and error by condition buckets. */

export interface WorstNight {
  evening: string;
  predC: number;
  actualC: number;
  errorC: number;
  cloudNightPct: number;
  windNightKmh: number;
  dewSunsetC: number;
  radiationLike: boolean;
}

function joined(records: readonly BacktestRecord[], nights: ReadonlyMap<string, NightRow>, product: BacktestProduct, model: BacktestModel, cutoffH: number) {
  return records.flatMap((r) => {
    const n = nights.get(r.evening);
    if (r.product !== product || r.model !== model || r.cutoffH !== cutoffH || r.predC === null || !n) return [];
    return [{ r: { ...r, predC: r.predC }, n }];
  });
}

export function worstNights(records: readonly BacktestRecord[], nights: ReadonlyMap<string, NightRow>, product: BacktestProduct, model: BacktestModel, cutoffH: number, k = 10): WorstNight[] {
  return joined(records, nights, product, model, cutoffH)
    .map(({ r, n }) => ({
      evening: r.evening,
      predC: r.predC,
      actualC: r.actualC,
      errorC: Math.round((r.predC - r.actualC) * 100) / 100,
      cloudNightPct: n.cloudNightPct,
      windNightKmh: n.windNightKmh,
      dewSunsetC: n.dewSunsetC,
      radiationLike: n.radiationLike,
    }))
    .sort((a, b) => Math.abs(b.errorC) - Math.abs(a.errorC) || a.evening.localeCompare(b.evening))
    .slice(0, k);
}

export interface BucketRow {
  label: string;
  errors: PointErrors;
}

export function errorsByBucket(
  records: readonly BacktestRecord[],
  nights: ReadonlyMap<string, NightRow>,
  product: BacktestProduct,
  model: BacktestModel,
  cutoffH: number,
  value: (n: NightRow) => number,
  edges: readonly number[],
  unit: string,
): BucketRow[] {
  const rows = joined(records, nights, product, model, cutoffH);
  const bounds = [Number.NEGATIVE_INFINITY, ...edges, Number.POSITIVE_INFINITY];
  return bounds.slice(0, -1).map((lo, i) => {
    const hi = bounds[i + 1]!;
    const inBucket = rows.filter(({ n }) => value(n) >= lo && value(n) < hi);
    const label = !Number.isFinite(lo) ? `< ${hi} ${unit}` : !Number.isFinite(hi) ? `≥ ${lo} ${unit}` : `${lo}-${hi} ${unit}`;
    return { label, errors: pointErrors(inBucket.map(({ r }) => ({ pred: r.predC, actual: r.actualC }))) };
  });
}

/** Quartile edges of the actual night minimum among the evaluated nights (for warm/cold bias). */
export function minimumQuartileEdges(records: readonly BacktestRecord[]): number[] {
  const actual = [...new Set(records.map((r) => `${r.evening}|${r.actualC}`))].map((s) => Number(s.split('|')[1]));
  return [0.25, 0.5, 0.75].map((q) => Math.round(quantile(actual, q) * 10) / 10);
}
