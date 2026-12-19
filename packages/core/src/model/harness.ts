import type { NightRow } from '../data/nights';
import type { SeriesPoint } from './series';
import { HOUR_MS, type ContextForecastHour, type ModelContext } from './types';

/**
 * Builds the inputs that would have been available at a cutoff time on a historic night: probe
 * readings are stood in by ERA5 values from sunset up to the cutoff (whole hours only, nothing
 * after the cutoff). The caller decides what the "forecast" is. For honest baselines that must
 * be an archived forecast, never ERA5.
 */
export const DEFAULT_CUTOFF_HOURS: readonly number[] = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

export interface CutoffCase {
  night: NightRow;
  cutoffH: number;
  ctx: ModelContext;
}

export function cutoffContext(
  night: NightRow & { series: readonly SeriesPoint[] },
  cutoffH: number,
  forecast?: readonly ContextForecastHour[],
): ModelContext | undefined {
  const nowMs = Date.parse(night.sunsetTs) + cutoffH * HOUR_MS;
  if (nowMs >= Date.parse(night.sunriseTs)) return undefined;
  const readings = night.series
    .filter((p) => Date.parse(p.ts) <= nowMs + 1)
    .map((p) => ({ ts: p.ts, tempC: p.tempC, rhPct: p.rhPct }));
  return { nowTs: new Date(nowMs).toISOString(), sunsetTs: night.sunsetTs, sunriseTs: night.sunriseTs, readings, forecast };
}

/** ERA5 values as perfect-prognosis forecast features (training M1/M3 only; never for B1). */
export function perfectPrognosis(series: readonly SeriesPoint[]): ContextForecastHour[] {
  return series.map((p) => ({ ts: p.ts, tempC: p.tempC, dewC: p.dewC, cloudPct: p.cloudPct, windKmh: p.windKmh }));
}
