import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { Site } from '../sites';
import { ForecastHourSchema } from '../types';
import { type ForecastCache, type ForecastClientOptions, type ForecastResult, getForecast, parseForecast } from './forecast';

/**
 * Offline-safe forecast access:
 * - a disk cache, so the last good forecast survives restarts and network loss;
 * - recorded fixtures (raw Open-Meteo responses), so a demo never depends on a live call.
 * The result always says where it came from (`live`, `cache`, `stale-cache`, `fixture`) and when
 * it was fetched, so the UI can show its age.
 */

const CacheEntrySchema = z.object({ fetchedAt: z.string(), hours: z.array(ForecastHourSchema) });

const safeKey = (key: string) => key.replace(/[^a-z0-9-]/gi, '_');

export function createDiskForecastCache(dir: string): ForecastCache {
  return {
    async get(key) {
      try {
        return CacheEntrySchema.parse(JSON.parse(readFileSync(join(dir, `${safeKey(key)}.json`), 'utf8')));
      } catch {
        return undefined; // missing or corrupt cache is treated as empty, never as fatal
      }
    },
    async set(key, value) {
      mkdirSync(dir, { recursive: true });
      const target = join(dir, `${safeKey(key)}.json`);
      const tmp = `${target}.tmp`;
      writeFileSync(tmp, JSON.stringify(value));
      renameSync(tmp, target); // atomic replace: a crash never leaves a half-written cache
    },
  };
}

export const ForecastFixtureSchema = z.object({
  source: z.string().min(1),
  siteId: z.string().min(1),
  evening: z.string().optional(),
  fetchedAt: z.string(),
  response: z.unknown(),
});
export type ForecastFixture = z.output<typeof ForecastFixtureSchema>;

export function loadForecastFixture(path: string): ForecastResult & { fixtureSource: string } {
  const fixture = ForecastFixtureSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
  return { hours: parseForecast(fixture.response), fetchedAt: fixture.fetchedAt, source: 'fixture', fixtureSource: fixture.source };
}

export type ForecastSourceSetting = 'live' | 'fixture';

export interface ForecastSourceOptions extends ForecastClientOptions {
  source: ForecastSourceSetting;
  fixturePath?: string;
}

/** Chooses live (with cache and stale fallback) or a recorded fixture, as configured. */
export async function resolveForecast(site: Pick<Site, 'id' | 'lat' | 'lon'>, opts: ForecastSourceOptions): Promise<ForecastResult> {
  if (opts.source === 'fixture') {
    if (!opts.fixturePath) throw new Error('FORECAST_SOURCE=fixture requires FORECAST_FIXTURE');
    return loadForecastFixture(opts.fixturePath);
  }
  return getForecast(site, opts);
}
