import type { NightRow } from './nights';

/** Only the temperature of each forecast hour is needed for the night minimum. */
type TempHour = { ts: string; tempC: number };

/**
 * Compares a forecast's night minimum with the ERA5 night minimum. Only nights where the forecast
 * covers every hour of the window are compared; the rest are counted as not covered.
 */

const HOUR_MS = 3_600_000;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Minimum forecast temperature over whole hours in [sunset, sunrise], or undefined if any hour is missing. */
export function forecastNightMin(byMs: ReadonlyMap<number, TempHour>, sunsetTs: string, sunriseTs: string): number | undefined {
  const start = Math.ceil(Date.parse(sunsetTs) / HOUR_MS) * HOUR_MS;
  const end = Date.parse(sunriseTs);
  let min = Number.POSITIVE_INFINITY;
  for (let t = start; t <= end; t += HOUR_MS) {
    const row = byMs.get(t);
    if (!row) return undefined;
    min = Math.min(min, row.tempC);
  }
  return Number.isFinite(min) ? min : undefined;
}

export interface GapStats {
  nightsCompared: number;
  nightsNotCovered: number;
  /** Mean of (forecast minimum - ERA5 minimum); positive means the forecast was warmer. */
  meanBiasC: number;
  maeC: number;
  rmseC: number;
  /** Share of compared nights where the forecast minimum was warmer than ERA5 by more than 1 C. */
  shareForecastWarmerBy1C: number;
}

export function forecastGap(nights: readonly NightRow[], forecastRows: readonly TempHour[]): GapStats & { perNight: { evening: string; forecastMinC: number; era5MinC: number }[] } {
  const byMs = new Map(forecastRows.map((r) => [Date.parse(r.ts), r]));
  const perNight = nights.flatMap((n) => {
    const fc = forecastNightMin(byMs, n.sunsetTs, n.sunriseTs);
    return fc === undefined ? [] : [{ evening: n.evening, forecastMinC: fc, era5MinC: n.tMinC }];
  });
  const diffs = perNight.map((p) => p.forecastMinC - p.era5MinC);
  const k = diffs.length || 1;
  return {
    nightsCompared: diffs.length,
    nightsNotCovered: nights.length - diffs.length,
    meanBiasC: round2(diffs.reduce((s, d) => s + d, 0) / k),
    maeC: round2(diffs.reduce((s, d) => s + Math.abs(d), 0) / k),
    rmseC: round2(Math.sqrt(diffs.reduce((s, d) => s + d * d, 0) / k)),
    shareForecastWarmerBy1C: round2(diffs.filter((d) => d > 1).length / k),
    perNight,
  };
}
