import { beforeEach, describe, expect, it } from 'vitest';
import type { Prediction } from '@pala/core';
import { createApp } from '../src/app';
import type { Handler } from '../src/http/types';
import { createMemoryRepo } from '../src/repo/memory-repo';
import type { Repo, StoredReading } from '../src/repo/repo';
import { fixedClock, httpEvent, silentLog } from './helpers';

const reading = (minute: number, tempC: number): StoredReading => ({
  v: 1,
  deviceId: 'sim-farrukhabad',
  ts: `2026-12-18T12:${String(minute).padStart(2, '0')}:00.000Z`,
  seq: minute,
  tempC,
  heightCm: 50,
  fwVersion: 'sim-1',
  source: 'simulator',
  quality: [],
  receivedAt: '2026-12-19T10:00:00.000Z',
});

describe('query endpoints', () => {
  let repo: Repo;
  let app: Handler;
  let clock: ReturnType<typeof fixedClock>;

  beforeEach(async () => {
    repo = createMemoryRepo();
    clock = fixedClock('2026-12-19T10:00:30Z');
    app = createApp({ repo, deviceKeys: new Map(), defaultFieldId: 'field-1', now: clock.now, log: silentLog });
    for (let m = 0; m < 10; m++) await repo.putReadingIdempotent(reading(m, 12 - m * 0.1));
  });

  const get = (path: string, query?: Record<string, string>, headers?: Record<string, string>) =>
    app(httpEvent('GET', path, { query, headers }));

  it('GET /readings returns exactly the inclusive window, ascending, with provenance', async () => {
    const res = await get('/readings', { deviceId: 'sim-farrukhabad', from: '2026-12-18T12:02:00Z', to: '2026-12-18T12:05:00Z' });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.count).toBe(4);
    expect(body.items.map((r: StoredReading) => r.seq)).toEqual([2, 3, 4, 5]);
    expect(body.items.every((r: StoredReading) => r.source === 'simulator')).toBe(true);
  });

  it('GET /readings validates its query', async () => {
    expect((await get('/readings', { deviceId: 'sim-farrukhabad' })).statusCode).toBe(400);
    expect((await get('/readings', { deviceId: 'BAD ID', from: '2026-12-18T12:00:00Z', to: '2026-12-18T13:00:00Z' })).statusCode).toBe(400);
    const reversed = await get('/readings', { deviceId: 'sim-farrukhabad', from: '2026-12-18T13:00:00Z', to: '2026-12-18T12:00:00Z' });
    expect(reversed.statusCode).toBe(400);
    const tooMany = await get('/readings', { deviceId: 'sim-farrukhabad', from: '2026-12-18T12:00:00Z', to: '2026-12-18T13:00:00Z', limit: '999999' });
    expect(tooMany.statusCode).toBe(400);
  });

  it('GET /readings/latest returns the newest N in ascending order', async () => {
    const res = await get('/readings/latest', { deviceId: 'sim-farrukhabad', limit: '3' });
    expect(JSON.parse(res.body).items.map((r: StoredReading) => r.seq)).toEqual([7, 8, 9]);
  });

  it('GET /devices/{id}/health reports stale by wall time', async () => {
    await repo.recordDeviceSeen({ deviceId: 'sim-farrukhabad', ts: '2026-12-18T12:09:00.000Z', receivedAt: '2026-12-19T10:00:00.000Z', fwVersion: 'sim-1', heightCm: 50, defaultFieldId: 'field-1' });
    expect(JSON.parse((await get('/devices/sim-farrukhabad/health')).body)).toMatchObject({ status: 'ok', fieldId: 'field-1', lastSeenTs: '2026-12-18T12:09:00.000Z' });
    clock.set('2026-12-19T10:06:00Z');
    expect(JSON.parse((await get('/devices/sim-farrukhabad/health')).body).status).toBe('stale');
    expect(JSON.parse((await get('/devices/unknown-device/health')).body).status).toBe('never-seen');
  });

  it('GET /predictions/latest returns 404 before any run and the latest afterwards', async () => {
    expect((await get('/predictions/latest')).statusCode).toBe(404);
    const p: Prediction = {
      fieldId: 'field-1', predictedAtTs: '2026-12-18T14:00:00.000Z', predictedMinC: 0.5, bandLowC: -0.5, bandHighC: 1.5,
      minAtTs: '2026-12-19T01:00:00.000Z', modelId: 'M2', risk: 'DANGER', reasons: ['r'], degraded: false, inputsHash: 'abcdef0123456789',
      inputs: { readingCount: 120, hoursSinceSunset: 2, forecastAvailable: true, sunsetTs: '2026-12-18T12:00:00.000Z', sunriseTs: '2026-12-19T01:40:00.000Z' },
    };
    await repo.putPrediction(p);
    expect(JSON.parse((await get('/predictions/latest', { fieldId: 'field-1' })).body).predictedMinC).toBe(0.5);
  });

  it('GET /alerts returns an empty list for a new field', async () => {
    expect(JSON.parse((await get('/alerts')).body)).toEqual({ fieldId: 'field-1', count: 0, items: [] });
  });

  it('answers CORS preflight for the local dashboard origin and refuses others', async () => {
    const pre = await app(httpEvent('OPTIONS', '/readings', { headers: { origin: 'http://localhost:3001' } }));
    expect(pre.statusCode).toBe(204);
    expect(pre.headers['access-control-allow-origin']).toBe('http://localhost:3001');
    const evil = await get('/readings/latest', { deviceId: 'sim-farrukhabad' }, { origin: 'https://evil.example' });
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns 404 for unknown routes, 405 for a wrong method, and handles trailing slashes', async () => {
    expect((await get('/nope')).statusCode).toBe(404);
    expect((await app(httpEvent('POST', '/alerts'))).statusCode).toBe(405);
    expect((await get('/health/')).statusCode).toBe(200);
  });

  it('normalises header names so mixed-case front ends (sam local) authenticate correctly', async () => {
    const keyed = createApp({ repo, deviceKeys: new Map([['k1', 'sim-farrukhabad']]), defaultFieldId: 'field-1', now: clock.now, log: silentLog });
    const body = { v: 1, deviceId: 'sim-farrukhabad', ts: '2026-12-18T13:00:00Z', seq: 1, tempC: 5, heightCm: 50, fwVersion: 'sim-1', source: 'simulator' };
    const res = await keyed(httpEvent('POST', '/readings', { body, headers: { 'X-Api-Key': 'k1', Origin: 'http://localhost:3001' } }));
    expect(res.statusCode).toBe(202);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3001');
  });

  it('turns a thrown error into a 500 without internals', async () => {
    const broken = createApp({
      repo: { ...repo, latestReadings: async () => { throw new Error('db exploded: secret detail'); } },
      deviceKeys: new Map(), defaultFieldId: 'field-1', now: clock.now, log: silentLog,
    });
    const res = await broken(httpEvent('GET', '/readings/latest', { query: { deviceId: 'sim-farrukhabad' } }));
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('secret');
  });
});
