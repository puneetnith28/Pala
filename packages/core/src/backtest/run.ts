import type { NightRow } from '../data/nights';
import { cutoffContext } from '../model/harness';
import { createB1 } from '../model/baselines';
import { type PredictInputs, type TrainedModels, predict } from '../model/predict';
import type { SeriesPoint } from '../model/series';
import { splitOf } from '../model/split';
import type { CropThreshold } from '../model/thresholds';
import { HOUR_MS, type ContextForecastHour } from '../model/types';
import type { ForecastArchiveRow } from '../weather/historical-forecast';

/**
 * Backtest harness: for every night and cutoff hour, rebuild exactly what was known at the cutoff
 * (ERA5 stand-in "probe" readings up to the cutoff only, plus an ARCHIVED forecast; never ERA5 as
 * the forecast) and record every model's answer against the ERA5 night minimum.
 *
 * Forecast products:
 * - prev-day1: issued about a day earlier; contains no information from after the cutoff (headline).
 * - hist: stitched first hours of later runs; later hours use runs started after the cutoff, so it
 *   is an optimistic upper bracket and is labelled as such.
 */

export type BacktestProduct = 'prev-day1' | 'hist';
export const BACKTEST_MODELS = ['PALA', 'M3', 'M1', 'M2', 'B0', 'B1'] as const;
export type BacktestModel = (typeof BACKTEST_MODELS)[number];

export interface BacktestRecord {
  evening: string;
  winter: string;
  cutoffH: number;
  product: BacktestProduct;
  model: BacktestModel;
  actualC: number;
  predC: number | null;
  /** Band and risk are produced only by the shipped engine (PALA). */
  bandLowC?: number | null;
  bandHighC?: number | null;
  risk?: string;
  degraded?: boolean;
}

export interface BacktestInput {
  nights: readonly (NightRow & { series: readonly SeriesPoint[] })[];
  forecasts: Readonly<Record<BacktestProduct, ReadonlyMap<number, ForecastArchiveRow>>>;
  models: TrainedModels;
  thresholds: CropThreshold;
  cutoffs: readonly number[];
  split: 'train' | 'test';
}

const orUndefined = (v: number | null) => (v === null ? undefined : v);

/** Archived forecast hours covering the night window, or undefined if any hour is missing. */
export function archivedForecastFor(byMs: ReadonlyMap<number, ForecastArchiveRow>, sunsetTs: string, sunriseTs: string): ContextForecastHour[] | undefined {
  const start = Math.floor(Date.parse(sunsetTs) / HOUR_MS) * HOUR_MS;
  const end = Math.ceil(Date.parse(sunriseTs) / HOUR_MS) * HOUR_MS;
  const out: ContextForecastHour[] = [];
  for (let t = start; t <= end; t += HOUR_MS) {
    const row = byMs.get(t);
    if (!row) return undefined;
    out.push({ ts: row.ts, tempC: row.tempC, dewC: orUndefined(row.dewC), cloudPct: orUndefined(row.cloudPct), windKmh: orUndefined(row.windKmh) });
  }
  return out;
}

export interface BacktestResult {
  records: BacktestRecord[];
  /** Nights skipped per product because the archived forecast did not cover them. */
  notCovered: Record<BacktestProduct, string[]>;
  nights: number;
}

export function runBacktest(input: BacktestInput): BacktestResult {
  const records: BacktestRecord[] = [];
  const notCovered: Record<BacktestProduct, string[]> = { 'prev-day1': [], hist: [] };
  const nights = input.nights.filter((n) => splitOf(n.winter) === input.split);
  const b1 = createB1();

  for (const night of nights) {
    for (const product of ['prev-day1', 'hist'] as const) {
      const forecast = archivedForecastFor(input.forecasts[product], night.sunsetTs, night.sunriseTs);
      if (!forecast) {
        notCovered[product].push(night.evening);
        continue;
      }
      for (const cutoffH of input.cutoffs) {
        const ctx = cutoffContext(night, cutoffH, forecast);
        if (!ctx) continue;
        const inputs: PredictInputs = { fieldId: 'backtest', ...ctx, thresholds: input.thresholds, models: input.models };
        const p = predict(inputs);
        const base = { evening: night.evening, winter: night.winter, cutoffH, product, actualC: night.tMinC };
        records.push({ ...base, model: 'PALA', predC: p.predictedMinC, bandLowC: p.bandLowC, bandHighC: p.bandHighC, risk: p.risk, degraded: p.degraded });
        for (const e of p.details?.estimates ?? []) {
          if (e.modelId === 'M1' || e.modelId === 'M2' || e.modelId === 'M3' || e.modelId === 'B0') records.push({ ...base, model: e.modelId, predC: e.minC });
        }
        records.push({ ...base, model: 'B1', predC: b1.estimate(ctx).minC });
      }
    }
  }
  return { records, notCovered, nights: nights.length };
}

const RECORD_COLUMNS = ['evening', 'winter', 'cutoffH', 'product', 'model', 'actualC', 'predC', 'bandLowC', 'bandHighC', 'risk', 'degraded'] as const;
const r2 = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(Math.round(v * 100) / 100));

export function recordsToCsv(records: readonly BacktestRecord[]): string {
  const lines = records.map((r) =>
    [r.evening, r.winter, r.cutoffH, r.product, r.model, r2(r.actualC), r2(r.predC), r2(r.bandLowC), r2(r.bandHighC), r.risk ?? '', r.degraded === undefined ? '' : String(r.degraded)].join(','),
  );
  return `${RECORD_COLUMNS.join(',')}\n${lines.join('\n')}\n`;
}

export function parseRecordsCsv(text: string): BacktestRecord[] {
  const [, ...lines] = text.trim().split(/\r?\n/);
  const num = (s: string | undefined) => (s === undefined || s === '' ? null : Number(s));
  return lines.map((line) => {
    const c = line.split(',');
    const rec: BacktestRecord = {
      evening: c[0]!,
      winter: c[1]!,
      cutoffH: Number(c[2]),
      product: c[3] as BacktestProduct,
      model: c[4] as BacktestModel,
      actualC: Number(c[5]),
      predC: num(c[6]),
    };
    if (rec.model === 'PALA') {
      rec.bandLowC = num(c[7]);
      rec.bandHighC = num(c[8]);
      rec.risk = c[9];
      rec.degraded = c[10] === 'true';
    }
    return rec;
  });
}
