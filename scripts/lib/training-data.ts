import { readFileSync, readdirSync } from 'node:fs';
import { type NightRow, type SeriesPoint, indexHourly, nightSeries, parseHourlyCsv, parseNightsCsv, splitOf } from '@pala/core';

export type NightWithSeries = NightRow & { series: SeriesPoint[] };

/** Loads the nights dataset with each night's hourly ERA5 series attached. */
export function loadNightsWithSeries(siteId: string): NightWithSeries[] {
  const nights = parseNightsCsv(readFileSync(`data/nights/${siteId}.csv`, 'utf8'));
  const rawDir = `data/raw/${siteId}`;
  const hourly = readdirSync(rawDir)
    .filter((f) => /^era5-\d{4}-\d{4}\.csv$/.test(f))
    .sort()
    .flatMap((f) => parseHourlyCsv(readFileSync(`${rawDir}/${f}`, 'utf8')));
  const byMs = indexHourly(hourly);
  return nights.flatMap((n) => {
    const series = nightSeries(n, byMs);
    return series ? [{ ...n, series }] : [];
  });
}

export function trainNights(all: readonly NightWithSeries[]): NightWithSeries[] {
  return all.filter((n) => splitOf(n.winter) === 'train');
}
