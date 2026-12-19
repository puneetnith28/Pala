import type { NightRow } from '../data/nights';
import type { HourlyWeather } from '../weather/archive';
import { HOUR_MS } from './types';

/**
 * Per-night hourly series from ERA5, used to train models and to build "what was known at the
 * cutoff" inputs for the backtest. The first point is interpolated at sunset; the rest are whole
 * hours up to sunrise. No minute-level interpolation is invented.
 */
export interface SeriesPoint {
  ts: string;
  tempC: number;
  rhPct: number;
  dewC: number;
  cloudPct: number;
  windKmh: number;
}

export function nightSeries(night: Pick<NightRow, 'sunsetTs' | 'sunriseTs'>, byMs: ReadonlyMap<number, HourlyWeather>): SeriesPoint[] | undefined {
  const sunset = Date.parse(night.sunsetTs);
  const sunrise = Date.parse(night.sunriseTs);
  const lo = Math.floor(sunset / HOUR_MS) * HOUR_MS;
  const a = byMs.get(lo);
  const b = byMs.get(lo + HOUR_MS);
  if (!a || !b) return undefined;
  const f = (sunset - lo) / HOUR_MS;
  const lerp = (x: number, y: number) => x + (y - x) * f;
  const points: SeriesPoint[] = [
    { ts: night.sunsetTs, tempC: lerp(a.tempC, b.tempC), rhPct: lerp(a.rhPct, b.rhPct), dewC: lerp(a.dewC, b.dewC), cloudPct: lerp(a.cloudPct, b.cloudPct), windKmh: lerp(a.windKmh, b.windKmh) },
  ];
  for (let t = lo + HOUR_MS; t <= sunrise; t += HOUR_MS) {
    const r = byMs.get(t);
    if (!r) return undefined;
    points.push({ ts: r.ts, tempC: r.tempC, rhPct: r.rhPct, dewC: r.dewC, cloudPct: r.cloudPct, windKmh: r.windKmh });
  }
  return points;
}

export function indexHourly(rows: readonly HourlyWeather[]): Map<number, HourlyWeather> {
  return new Map(rows.map((r) => [Date.parse(r.ts), r]));
}
