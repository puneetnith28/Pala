import { describe, expect, it } from 'vitest';
import { createLogger, loadConfig, type ReadingInput } from '@pala/core';
import { generateNight } from '@pala/sim';
import { createMemoryRepo } from '../src/repo/memory-repo';
import type { StoredReading } from '../src/repo/repo';
import { createDataTimeScheduler } from '../src/scheduler/scheduler';
import { createLocalRuntime } from '../src/runtime';
import { testPrediction } from './helpers';
import { httpEvent } from './helpers';

const START = '2026-12-18T12:00:00.000Z';

function setup() {
  const lines: string[] = [];
  const config = loadConfig({ DATA_MODE: 'simulated', DEVICE_API_KEYS: 'sim-farrukhabad:k' });
  const runtime = createLocalRuntime({
    config,
    repo: createMemoryRepo(),
    log: createLogger({ component: 't', sink: (l) => lines.push(l) }),
    now: () => new Date('2026-12-19T10:00:00Z'),
    prediction: testPrediction(),
  });
  const post = (payload: ReadingInput) => runtime.app(httpEvent('POST', '/readings', { body: payload, headers: { 'x-api-key': 'k' } }));
  const query = async () => {
    const res = await runtime.app(httpEvent('GET', '/readings', { query: { deviceId: 'sim-farrukhabad', from: START, to: '2026-12-19T03:00:00Z', limit: '2000' } }));
    return JSON.parse(res.body) as { count: number; items: StoredReading[] };
  };
  const runs = () => lines.map((l) => JSON.parse(l)).filter((e) => (e.msg === 'prediction stored' || e.msg === 'prediction unchanged'));
  return { runtime, post, query, runs };
}

describe('idempotency, ordering and late data', () => {
  it('ingests the wifi-dropout night completely, stores it in time order and flags the late backlog', async () => {
    const { runtime, post, query } = setup();
    const night = generateNight({ scenario: 'wifi-dropout', startTs: START, durationMin: 810, seed: 5, deviceId: 'sim-farrukhabad' });
    const statuses = new Set<number>();
    for (const { payload } of night) statuses.add((await post(payload)).statusCode);
    await runtime.idle();

    expect(statuses).toEqual(new Set([202]));
    const { count, items } = await query();
    expect(count).toBe(811);
    expect(items.map((r) => r.seq)).toEqual(Array.from({ length: 811 }, (_, i) => i)); // stored by data time
    const late = items.filter((r) => r.quality.includes('lateArrival')).map((r) => r.seq);
    expect(late).toEqual(Array.from({ length: 80 }, (_, i) => 180 + i));
  });

  it('stores nothing twice when a whole batch is re-sent (device retry after a lost response)', async () => {
    const { runtime, post, query } = setup();
    const night = generateNight({ scenario: 'calm-clear-frost', startTs: START, durationMin: 60, seed: 2, deviceId: 'sim-farrukhabad' });
    for (const { payload } of night) await post(payload);
    const retries = await Promise.all(night.map(({ payload }) => post(payload)));
    await runtime.idle();
    expect(retries.every((r) => r.statusCode === 200 && JSON.parse(r.body).duplicate === true)).toBe(true);
    expect((await query()).count).toBe(61);
  });

  it('accepts readings in any arrival order and returns them in data-time order', async () => {
    const { runtime, post, query } = setup();
    const night = generateNight({ scenario: 'calm-clear-frost', startTs: START, durationMin: 30, seed: 3, deviceId: 'sim-farrukhabad' });
    for (const { payload } of [...night].reverse()) await post(payload);
    await runtime.idle();
    expect((await query()).items.map((r) => r.seq)).toEqual(Array.from({ length: 31 }, (_, i) => i));
  });

  it('re-runs the prediction when late data changes tonight’s inputs', async () => {
    const { runtime, post, runs } = setup();
    const night = generateNight({ scenario: 'wifi-dropout', startTs: START, durationMin: 300, seed: 5, deviceId: 'sim-farrukhabad' });
    for (const { payload } of night) await post(payload);
    await runtime.idle();
    // A late backlog arrives after the live 16:30 reading, so at least one run is requested at
    // the newest data time once the backlog is in.
    const afterBacklog = runs().filter((r) => r.nowTs >= '2026-12-18T16:31:00.000Z');
    expect(afterBacklog.length).toBeGreaterThanOrEqual(1);
  });
});

describe('createDataTimeScheduler late handling', () => {
  it('requests a re-run at the newest data time for a late reading', async () => {
    const calls: string[] = [];
    const s = createDataTimeScheduler({ trigger: async (r) => void calls.push(r.nowTs) });
    await s.observe('2026-12-18T16:30:00Z');
    await s.observe('2026-12-18T15:00:00Z', true);
    expect(calls).toEqual(['2026-12-18T16:30:00.000Z', '2026-12-18T16:30:00.000Z']);
  });
});
