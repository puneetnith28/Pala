import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createDiskForecastCache, loadForecastFixture, resolveForecast } from '../src/weather/forecast-source';
import type { FetchFn } from '../src/weather/openmeteo';

const recorded = JSON.parse(readFileSync(fileURLToPath(new URL('../fixtures/openmeteo-forecast.json', import.meta.url)), 'utf8'));
const site = { id: 'farrukhabad', lat: 27.39, lon: 79.58 };
const failingFetch: FetchFn = async () => {
  throw new Error('network down');
};
const noSleep = async () => undefined;

describe('disk forecast cache', () => {
  it('persists across instances and ignores a corrupt file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pala-cache-'));
    const hours = [{ ts: '2026-12-19T12:00:00.000Z', tempC: 10, rhPct: 60, dewC: 3, cloudPct: 0, windKmh: 4 }];
    await createDiskForecastCache(dir).set('forecast:farrukhabad', { fetchedAt: '2026-12-19T10:00:00.000Z', hours });
    expect(await createDiskForecastCache(dir).get('forecast:farrukhabad')).toEqual({ fetchedAt: '2026-12-19T10:00:00.000Z', hours });
    writeFileSync(join(dir, 'forecast_farrukhabad.json'), '{broken');
    expect(await createDiskForecastCache(dir).get('forecast:farrukhabad')).toBeUndefined();
  });

  it('serves the last good forecast, marked stale, when the network is down', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pala-cache-'));
    const cache = createDiskForecastCache(dir);
    const okFetch: FetchFn = async () => ({ ok: true, status: 200, json: async () => recorded });
    await resolveForecast(site, { source: 'live', fetch: okFetch, cache, now: () => new Date('2026-12-19T10:00:00Z') });
    const offline = await resolveForecast(site, { source: 'live', fetch: failingFetch, cache, sleep: noSleep, now: () => new Date('2026-12-19T13:00:00Z') });
    expect(offline.source).toBe('stale-cache');
    expect(offline.fetchedAt).toBe('2026-12-19T10:00:00.000Z');
  });
});

describe('forecast fixtures', () => {
  it('loads a recorded fixture with no network at all', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pala-fixture-'));
    const path = join(dir, 'fixture.json');
    writeFileSync(path, JSON.stringify({ source: 'test recording', siteId: 'farrukhabad', fetchedAt: '2026-12-19T06:00:00.000Z', response: recorded }));
    const res = await resolveForecast(site, { source: 'fixture', fixturePath: path, fetch: failingFetch });
    expect(res.source).toBe('fixture');
    expect(res.hours).toHaveLength(48);
    expect(loadForecastFixture(path).fixtureSource).toBe('test recording');
  });

  it('requires a fixture path in fixture mode', async () => {
    await expect(resolveForecast(site, { source: 'fixture' })).rejects.toThrow(/FORECAST_FIXTURE/);
  });
});
