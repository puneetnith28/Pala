import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createMemoryForecastCache, forecastUrl, getForecast, parseForecast } from '../src/weather/forecast';
import { type FetchFn, OpenMeteoError, getJson } from '../src/weather/openmeteo';

const recorded = JSON.parse(readFileSync(fileURLToPath(new URL('../fixtures/openmeteo-forecast.json', import.meta.url)), 'utf8'));
const site = { id: 'farrukhabad', lat: 27.39, lon: 79.58 };

const okFetch = (body: unknown): FetchFn => async () => ({ ok: true, status: 200, json: async () => body });
const statusFetch = (status: number, calls: { n: number }): FetchFn => async () => {
  calls.n++;
  return { ok: false, status, json: async () => ({}) };
};
const noSleep = async () => undefined;

describe('parseForecast', () => {
  it('normalises a recorded Open-Meteo response to UTC ForecastHour rows', () => {
    const hours = parseForecast(recorded);
    expect(hours).toHaveLength(48);
    expect(hours[0]!.ts).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/);
    expect(hours.every((h) => h.rhPct >= 0 && h.rhPct <= 100 && h.windKmh >= 0)).toBe(true);
    expect(hours.every((h) => h.dewC <= h.tempC + 0.5)).toBe(true);
  });

  it('rejects malformed shapes and mismatched column lengths', () => {
    expect(() => parseForecast({ hourly: {} })).toThrow();
    const broken = structuredClone(recorded);
    broken.hourly.temperature_2m.pop();
    expect(() => parseForecast(broken)).toThrow(/temperature_2m/);
  });

  it('drops hours with missing required values instead of inventing them', () => {
    const gappy = structuredClone(recorded);
    gappy.hourly.dew_point_2m[5] = null;
    expect(parseForecast(gappy)).toHaveLength(47);
  });
});

describe('forecastUrl', () => {
  it('requests UTC hourly variables for the site', () => {
    const url = new URL(forecastUrl(site));
    expect(url.searchParams.get('timezone')).toBe('GMT');
    expect(url.searchParams.get('hourly')).toContain('dew_point_2m');
    expect(url.searchParams.get('latitude')).toBe('27.39');
  });
});

describe('getJson', () => {
  it('retries server errors with backoff, then gives up', async () => {
    const calls = { n: 0 };
    await expect(getJson('https://x', { fetch: statusFetch(503, calls), sleep: noSleep, retries: 2 })).rejects.toThrow(/503/);
    expect(calls.n).toBe(3);
  });

  it('never retries a 429 or other 4xx', async () => {
    const calls = { n: 0 };
    await expect(getJson('https://x', { fetch: statusFetch(429, calls), sleep: noSleep })).rejects.toBeInstanceOf(OpenMeteoError);
    expect(calls.n).toBe(1);
  });
});

describe('getForecast', () => {
  it('serves a fresh cache entry without calling the API, then refetches after the TTL', async () => {
    const cache = createMemoryForecastCache();
    let clock = new Date('2026-12-19T10:00:00Z');
    const calls = { n: 0 };
    const fetch: FetchFn = async () => {
      calls.n++;
      return { ok: true, status: 200, json: async () => recorded };
    };
    expect((await getForecast(site, { fetch, cache, now: () => clock })).source).toBe('live');
    clock = new Date('2026-12-19T10:20:00Z');
    expect((await getForecast(site, { fetch, cache, now: () => clock })).source).toBe('cache');
    clock = new Date('2026-12-19T10:31:00Z');
    expect((await getForecast(site, { fetch, cache, now: () => clock })).source).toBe('live');
    expect(calls.n).toBe(2);
  });

  it('falls back to the last good forecast marked stale when the API fails', async () => {
    const cache = createMemoryForecastCache();
    await getForecast(site, { fetch: okFetch(recorded), cache, now: () => new Date('2026-12-19T10:00:00Z') });
    const res = await getForecast(site, { fetch: statusFetch(500, { n: 0 }), cache, sleep: noSleep, now: () => new Date('2026-12-19T12:00:00Z') });
    expect(res.source).toBe('stale-cache');
    expect(res.fetchedAt).toBe('2026-12-19T10:00:00.000Z');
  });

  it('propagates the error when there is nothing cached', async () => {
    await expect(getForecast(site, { fetch: statusFetch(500, { n: 0 }), sleep: noSleep })).rejects.toThrow();
  });
});
