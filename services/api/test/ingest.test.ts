import { beforeEach, describe, expect, it } from 'vitest';
import { readingFixture } from '@pala/core';
import { createIngestHandler } from '../src/handlers/ingest';
import { createMemoryRepo } from '../src/repo/memory-repo';
import type { Repo } from '../src/repo/repo';
import { fixedClock, httpEvent, silentLog } from './helpers';

const KEYS = new Map([
  ['probe-key', 'pala-dev-1'],
  ['sim-key', 'sim-farrukhabad'],
]);

const base = readingFixture('normal-evening').payload; // pala-dev-1, 2026-12-19T12:30:00Z, 14.2 C

describe('POST /readings', () => {
  let repo: Repo;
  let clock: ReturnType<typeof fixedClock>;
  let handler: ReturnType<typeof createIngestHandler>;

  beforeEach(() => {
    repo = createMemoryRepo();
    clock = fixedClock('2026-12-19T12:30:05Z');
    handler = createIngestHandler({ repo, deviceKeys: KEYS, defaultFieldId: 'field-1', now: clock.now, log: silentLog });
  });

  /** `key: null` sends no x-api-key header at all. */
  const post = (body: unknown, key: string | null = 'probe-key', rawBody?: string) =>
    handler(httpEvent('POST', '/readings', { body, rawBody, headers: key === null ? {} : { 'x-api-key': key } }));

  it('stores a valid reading with 202 and records the device', async () => {
    const res = await post(base);
    expect(res.statusCode).toBe(202);
    expect(JSON.parse(res.body)).toMatchObject({ accepted: true, duplicate: false, ts: '2026-12-19T12:30:00.000Z' });
    const [stored] = await repo.latestReadings('pala-dev-1', 1);
    expect(stored).toMatchObject({ tempC: 14.2, receivedAt: '2026-12-19T12:30:05.000Z' });
    expect(await repo.getDevice('pala-dev-1')).toMatchObject({ fieldId: 'field-1', lastSeenTs: '2026-12-19T12:30:00.000Z' });
  });

  it('answers a retried POST with 200 duplicate and stores nothing new', async () => {
    await post(base);
    const res = await post(base);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).duplicate).toBe(true);
    expect(await repo.latestReadings('pala-dev-1', 10)).toHaveLength(1);
  });

  it('returns 401 for a missing or unknown key, before inspecting the body', async () => {
    expect((await post(base, null)).statusCode).toBe(401);
    expect((await post(base, 'wrong')).statusCode).toBe(401);
    expect((await post(undefined, 'wrong', '{not json')).statusCode).toBe(401);
  });

  it('returns 401 when a valid key posts for another device', async () => {
    expect((await post(base, 'sim-key')).statusCode).toBe(401);
  });

  it('returns 400 with field errors for a schema failure, and for malformed JSON', async () => {
    const bad = await post(readingFixture('probe-disconnected-127').payload);
    expect(bad.statusCode).toBe(400);
    expect(JSON.parse(bad.body).error.fieldErrors.tempC).toBeDefined();
    expect((await post(undefined, 'probe-key', '{not json')).statusCode).toBe(400);
    expect((await post(undefined, 'probe-key')).statusCode).toBe(400);
  });

  it('rejects a sensor timestamp more than five minutes in the future', async () => {
    const res = await post({ ...base, ts: '2026-12-19T12:40:00Z' });
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error).toMatch(/future/);
  });

  it('allows simulated timelines to run ahead of the wall clock', async () => {
    const sim = { ...readingFixture('simulator-reading').payload, ts: '2026-12-20T03:00:00Z' };
    expect((await post(sim, 'sim-key')).statusCode).toBe(202);
  });

  it('accepts an old buffered sensor reading and flags it lateArrival', async () => {
    const res = await post({ ...base, ts: '2026-12-19T11:00:00Z' });
    expect(res.statusCode).toBe(202);
    expect(JSON.parse(res.body).quality).toEqual(['lateArrival']);
  });

  it('flags a spike against the previous reading within ten minutes', async () => {
    await post(base);
    clock.set('2026-12-19T12:31:05Z');
    const res = await post({ ...base, ts: '2026-12-19T12:31:00Z', tempC: 21 });
    expect(JSON.parse(res.body).quality).toContain('spike');
  });

  it('applies the device calibration offset to sensor readings and tags them', async () => {
    await repo.putDevice({ deviceId: 'pala-dev-1', fieldId: 'field-1', heightCm: 50, calibrationOffsetC: -0.3 });
    const res = await post(base);
    expect(JSON.parse(res.body).quality).toContain('calibrated');
    expect((await repo.latestReadings('pala-dev-1', 1))[0]!.tempC).toBe(13.9);
  });

  it('rejects oversized bodies with 413', async () => {
    const res = await post(undefined, 'probe-key', JSON.stringify({ ...base, note: 'x'.repeat(9000) }));
    expect(res.statusCode).toBe(413);
  });
});
