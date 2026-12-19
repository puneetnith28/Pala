import type { NightRow } from '../data/nights';
import { fitOls, predictLinear } from '../model/ols';
import { assertTrainOnly } from '../model/split';
import { type EventScores, type PointErrors, eventScores, pointErrors } from './metrics';
import { BACKTEST_MODELS, type BacktestModel, type BacktestProduct, type BacktestRecord } from './run';

/**
 * Turns raw backtest records into comparison tables. All aggregation lives here so every number
 * in the evidence pack has one definition.
 */

export type Pair = { pred: number; actual: number };

function pairsOf(records: readonly BacktestRecord[]): Pair[] {
  return records.flatMap((r) => (r.predC === null ? [] : [{ pred: r.predC, actual: r.actualC }]));
}

const key = (r: Pick<BacktestRecord, 'evening' | 'cutoffH' | 'product'>) => `${r.evening}|${r.cutoffH}|${r.product}`;

export function cutoffsOf(records: readonly BacktestRecord[]): number[] {
  return [...new Set(records.map((r) => r.cutoffH))].sort((a, b) => a - b);
}

export interface ModelTableRow {
  cutoffH: number;
  byModel: Record<BacktestModel, PointErrors>;
}

/** Point errors per cutoff and model for one forecast product (each model on its available nights). */
export function modelTable(records: readonly BacktestRecord[], product: BacktestProduct): ModelTableRow[] {
  const rows = records.filter((r) => r.product === product);
  return cutoffsOf(rows).map((cutoffH) => {
    const at = rows.filter((r) => r.cutoffH === cutoffH);
    const byModel = Object.fromEntries(BACKTEST_MODELS.map((m) => [m, pointErrors(pairsOf(at.filter((r) => r.model === m)))])) as Record<BacktestModel, PointErrors>;
    return { cutoffH, byModel };
  });
}

export interface PairedSkill {
  cutoffH: number;
  n: number;
  maeModelC: number | null;
  maeBaselineC: number | null;
  /** 1 - MAE_model / MAE_baseline on identical night/cutoff pairs; positive means better than the baseline. */
  skill: number | null;
}

/** Compares two models on exactly the same (night, cutoff) pairs, so neither gets easier nights. */
export function pairedSkill(records: readonly BacktestRecord[], product: BacktestProduct, model: BacktestModel, baseline: BacktestModel): PairedSkill[] {
  const rows = records.filter((r) => r.product === product);
  const base = new Map(rows.filter((r) => r.model === baseline && r.predC !== null).map((r) => [key(r), r]));
  return cutoffsOf(rows).map((cutoffH) => {
    const pairs = rows
      .filter((r) => r.model === model && r.cutoffH === cutoffH && r.predC !== null && base.has(key(r)))
      .map((r) => ({ m: { pred: r.predC!, actual: r.actualC }, b: { pred: base.get(key(r))!.predC!, actual: r.actualC } }));
    const em = pointErrors(pairs.map((p) => p.m));
    const eb = pointErrors(pairs.map((p) => p.b));
    const skill = em.maeC !== null && eb.maeC !== null && eb.maeC > 0 ? Math.round((1 - em.maeC / eb.maeC) * 1000) / 1000 : null;
    return { cutoffH, n: pairs.length, maeModelC: em.maeC, maeBaselineC: eb.maeC, skill };
  });
}

export interface AblationRow {
  cutoffH: number;
  full: PointErrors;
  withoutCoolingCurve: PointErrors;
  withoutBlend: PointErrors;
}

/** Ablations from the records: without M2 (= M1), without blending (= M2, falling back to M1). */
export function ablationTable(records: readonly BacktestRecord[], product: BacktestProduct): AblationRow[] {
  const rows = records.filter((r) => r.product === product);
  const byKeyModel = new Map(rows.map((r) => [`${key(r)}|${r.model}`, r]));
  return cutoffsOf(rows).map((cutoffH) => {
    const m3 = rows.filter((r) => r.model === 'M3' && r.cutoffH === cutoffH && r.predC !== null);
    const pick = (m: BacktestModel, r: BacktestRecord) => byKeyModel.get(`${key(r)}|${m}`)?.predC ?? null;
    const noBlend = m3.flatMap((r) => {
      const p = pick('M2', r) ?? pick('M1', r);
      return p === null ? [] : [{ pred: p, actual: r.actualC }];
    });
    const noCurve = m3.flatMap((r) => {
      const p = pick('M1', r);
      return p === null ? [] : [{ pred: p, actual: r.actualC }];
    });
    return { cutoffH, full: pointErrors(pairsOf(m3)), withoutCoolingCurve: pointErrors(noCurve), withoutBlend: pointErrors(noBlend) };
  });
}

/** Event-detection contingency per cutoff for one model, product and threshold. */
export function eventTable(records: readonly BacktestRecord[], product: BacktestProduct, model: BacktestModel, thresholdC: number): (EventScores & { cutoffH: number })[] {
  const rows = records.filter((r) => r.product === product && r.model === model);
  return cutoffsOf(rows).map((cutoffH) => ({ cutoffH, ...eventScores(pairsOf(rows.filter((r) => r.cutoffH === cutoffH)), thresholdC) }));
}

export interface CalibrationRow {
  cutoffH: number;
  n: number;
  covered: number;
  rate: number | null;
  /** Share of nights colder than the band's cold edge (dangerous misses for frost). */
  belowRate: number | null;
  aboveRate: number | null;
  meanWidthC: number | null;
}

/** Band coverage of the shipped engine per cutoff, split into misses below and above the band. */
export function calibrationTable(records: readonly BacktestRecord[], product: BacktestProduct): CalibrationRow[] {
  const rows = records.filter((r) => r.product === product && r.model === 'PALA' && r.bandLowC != null && r.bandHighC != null);
  const ratio = (a: number, b: number) => (b === 0 ? null : Math.round((a / b) * 1000) / 1000);
  return cutoffsOf(rows).map((cutoffH) => {
    const at = rows.filter((r) => r.cutoffH === cutoffH);
    const below = at.filter((r) => r.actualC < r.bandLowC!).length;
    const above = at.filter((r) => r.actualC > r.bandHighC!).length;
    const covered = at.length - below - above;
    const width = at.reduce((s, r) => s + (r.bandHighC! - r.bandLowC!), 0);
    return {
      cutoffH,
      n: at.length,
      covered,
      rate: ratio(covered, at.length),
      belowRate: ratio(below, at.length),
      aboveRate: ratio(above, at.length),
      meanWidthC: at.length ? Math.round((width / at.length) * 100) / 100 : null,
    };
  });
}

export interface DewAblation {
  featuresFull: string[];
  featuresWithoutDew: string[];
  test: { full: PointErrors; withoutDew: PointErrors };
}

/**
 * Refits the regression with and without the dew point on TRAINING nights and compares them on
 * test nights. Both use ERA5 night features (perfect prognosis), so only the dew point differs.
 */
export function dewPointAblation(train: readonly NightRow[], test: readonly NightRow[]): DewAblation {
  assertTrainOnly(train, 'dewPointAblation');
  const full = (n: NightRow) => [n.tSunsetC, n.dewSunsetC, n.cloudNightPct, n.windNightKmh];
  const noDew = (n: NightRow) => [n.tSunsetC, n.cloudNightPct, n.windNightKmh];
  const bFull = fitOls(train.map(full), train.map((n) => n.tMinC));
  const bNoDew = fitOls(train.map(noDew), train.map((n) => n.tMinC));
  return {
    featuresFull: ['tSunsetC', 'dewSunsetC', 'cloudNightPct', 'windNightKmh'],
    featuresWithoutDew: ['tSunsetC', 'cloudNightPct', 'windNightKmh'],
    test: {
      full: pointErrors(test.map((n) => ({ pred: predictLinear(bFull, full(n)), actual: n.tMinC }))),
      withoutDew: pointErrors(test.map((n) => ({ pred: predictLinear(bNoDew, noDew(n)), actual: n.tMinC }))),
    },
  };
}
