import type { Site } from '../sites';
import { ForecastHourSchema, type ForecastHour } from '../types';
import { type FetchOptions, HourlyResponseSchema, buildUrl, getJson, zipHourly } from './openmeteo';

export const FORECAST_BASE_URL = 'https://api.open-meteo.com/v1/forecast';
export const FORECAST_VARIABLES = [
  'temperature_2m',
  'relative_humidity_2m',
  'dew_point_2m',
  'cloud_cover',
  'cloud_cover_low',
  'wind_speed_10m',
] as const;
export const FORECAST_CACHE_TTL_MS = 30 * 60_000;

export function forecastUrl(site: Pick<Site, 'lat' | 'lon'>, days = 3): string {
  return buildUrl(FORECAST_BASE_URL, {
    latitude: site.lat,
    longitude: site.lon,
    hourly: FORECAST_VARIABLES.join(','),
    timezone: 'GMT',
    forecast_days: days,
  });
}

/** Validates an Open-Meteo forecast response and normalises it to ForecastHour rows (UTC). */
export function parseForecast(json: unknown): ForecastHour[] {
  const rows = zipHourly(HourlyResponseSchema.parse(json), FORECAST_VARIABLES);
  return rows
    .filter((r) => r.temperature_2m !== null && r.relative_humidity_2m !== null && r.dew_point_2m !== null && r.cloud_cover !== null && r.wind_speed_10m !== null)
    .map((r) =>
      ForecastHourSchema.parse({
        ts: r.ts,
        tempC: r.temperature_2m,
        rhPct: r.relative_humidity_2m,
        dewC: r.dew_point_2m,
        cloudPct: r.cloud_cover,
        cloudLowPct: r.cloud_cover_low ?? undefined,
        windKmh: r.wind_speed_10m,
      }),
    );
}

export interface ForecastResult {
  hours: ForecastHour[];
  fetchedAt: string;
  source: 'live' | 'cache' | 'stale-cache' | 'fixture';
}

/** Small cache port so the forecast is fetched at most once per TTL (disk version: forecast-cache.ts). */
export interface ForecastCache {
  get(key: string): Promise<{ fetchedAt: string; hours: ForecastHour[] } | undefined>;
  set(key: string, value: { fetchedAt: string; hours: ForecastHour[] }): Promise<void>;
}

export function createMemoryForecastCache(): ForecastCache {
  const store = new Map<string, { fetchedAt: string; hours: ForecastHour[] }>();
  return {
    get: async (k) => store.get(k),
    set: async (k, v) => void store.set(k, v),
  };
}

export interface ForecastClientOptions extends FetchOptions {
  cache?: ForecastCache;
  now?: () => Date;
  ttlMs?: number;
}

/**
 * Returns the hourly forecast for a site: a fresh cache entry if one exists, otherwise a live
 * call. If the live call fails and an older cache entry exists, it is returned marked
 * `stale-cache` so the UI can show its age; with no cache, the error propagates.
 */
export async function getForecast(site: Pick<Site, 'id' | 'lat' | 'lon'>, opts: ForecastClientOptions = {}): Promise<ForecastResult> {
  const now = opts.now ?? (() => new Date());
  const cache = opts.cache;
  const key = `forecast:${site.id}`;
  const cached = await cache?.get(key);
  if (cached && now().getTime() - Date.parse(cached.fetchedAt) < (opts.ttlMs ?? FORECAST_CACHE_TTL_MS)) {
    return { ...cached, source: 'cache' };
  }
  try {
    const hours = parseForecast(await getJson(forecastUrl(site), opts));
    const fresh = { fetchedAt: now().toISOString(), hours };
    await cache?.set(key, fresh);
    return { ...fresh, source: 'live' };
  } catch (err) {
    if (cached) return { ...cached, source: 'stale-cache' };
    throw err;
  }
}
