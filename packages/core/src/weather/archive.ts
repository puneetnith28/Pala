import { z } from 'zod';
import type { Site } from '../sites';
import { type FetchOptions, HourlyResponseSchema, buildUrl, getJson, zipHourly } from './openmeteo';

/**
 * ERA5 reanalysis from Open-Meteo's historical weather API. ERA5 is requested explicitly
 * (`models=era5`, 0.25° grid) so the data source is unambiguous in the evidence pack.
 */
export const ARCHIVE_BASE_URL = 'https://archive-api.open-meteo.com/v1/archive';
export const ARCHIVE_VARIABLES = ['temperature_2m', 'relative_humidity_2m', 'dew_point_2m', 'cloud_cover', 'wind_speed_10m'] as const;
export const HOURLY_CSV_HEADER = 'ts,tempC,rhPct,dewC,cloudPct,windKmh';

export interface HourlyWeather {
  ts: string;
  tempC: number;
  rhPct: number;
  dewC: number;
  cloudPct: number;
  windKmh: number;
}

const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export function archiveUrl(site: Pick<Site, 'lat' | 'lon'>, startDate: string, endDate: string): string {
  DateSchema.parse(startDate);
  DateSchema.parse(endDate);
  return buildUrl(ARCHIVE_BASE_URL, {
    latitude: site.lat,
    longitude: site.lon,
    start_date: startDate,
    end_date: endDate,
    hourly: ARCHIVE_VARIABLES.join(','),
    models: 'era5',
    timezone: 'GMT',
  });
}

export interface ParsedArchive {
  rows: HourlyWeather[];
  /** Hours the API returned with any missing value (dropped, never interpolated here). */
  missingHours: string[];
  gridLat: number;
  gridLon: number;
}

export function parseArchive(json: unknown): ParsedArchive {
  const resp = HourlyResponseSchema.parse(json);
  const records = zipHourly(resp, ARCHIVE_VARIABLES);
  const complete = (r: (typeof records)[number]) => ARCHIVE_VARIABLES.every((v) => typeof r[v] === 'number');
  return {
    rows: records.filter(complete).map((r) => ({
      ts: r.ts,
      tempC: r.temperature_2m as number,
      rhPct: r.relative_humidity_2m as number,
      dewC: r.dew_point_2m as number,
      cloudPct: r.cloud_cover as number,
      windKmh: r.wind_speed_10m as number,
    })),
    missingHours: records.filter((r) => !complete(r)).map((r) => r.ts),
    gridLat: resp.latitude,
    gridLon: resp.longitude,
  };
}

export async function fetchArchive(site: Pick<Site, 'lat' | 'lon'>, startDate: string, endDate: string, opts: FetchOptions = {}): Promise<ParsedArchive> {
  return parseArchive(await getJson(archiveUrl(site, startDate, endDate), opts));
}

/** The replay CSV format (see packages/sim/src/replay.ts). */
export function toHourlyCsv(rows: readonly HourlyWeather[], comment?: string): string {
  const lines = rows.map((r) => `${r.ts},${r.tempC},${r.rhPct},${r.dewC},${r.cloudPct},${r.windKmh}`);
  return `${comment ? `# ${comment}\n` : ''}${HOURLY_CSV_HEADER}\n${lines.join('\n')}\n`;
}

/** Winter starting in December of `startYear`: 1 December to 1 March (covers the last night). */
export function winterRange(startYear: number): { startDate: string; endDate: string; label: string } {
  return { startDate: `${startYear}-12-01`, endDate: `${startYear + 1}-03-01`, label: `${startYear}-${startYear + 1}` };
}
