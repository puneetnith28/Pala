import { describe, expect, it } from 'vitest';
import { createRunPredictionHandler } from '../src/handlers/admin';
import {
  type RunRequest,
  type Timers,
  createDataTimeScheduler,
  createIntervalScheduler,
  createSerialRunner,
} from '../src/scheduler/scheduler';
import { createMemoryRepo } from '../src/repo/memory-repo';
import { runPrediction } from '../src/services/prediction-run';
import { httpEvent, silentLog } from './helpers';

function fakeTimers() {
  const fns: { fn: () => void; ms: number }[] = [];
  const timers: Timers = {
    setInterval: (fn, ms) => fns.push({ fn, ms }) - 1,
    clearInterval: (h) => fns.splice(h as number, 1),
  };
  return { timers, tick: () => fns.forEach((f) => f.fn()), fns };
}

describe('createIntervalScheduler', () => {
  it('fires on the configured wall-clock interval and stops cleanly', () => {
    const calls: RunRequest[] = [];
    const t = fakeTimers();
    const s = createIntervalScheduler({ trigger: async (r) => void calls.push(r), intervalMin: 15, now: () => new Date('2026-12-19T15:00:00Z'), timers: t.timers });
    s.start();
    s.start(); // idempotent
    expect(t.fns).toHaveLength(1);
    expect(t.fns[0]!.ms).toBe(15 * 60_000);
    t.tick();
    expect(calls).toEqual([{ nowTs: '2026-12-19T15:00:00.000Z', reason: 'interval' }]);
    s.stop();
    expect(t.fns).toHaveLength(0);
  });
});

describe('createDataTimeScheduler', () => {
  it('fires once per 30-minute data-time bucket and ignores late readings', async () => {
    const calls: string[] = [];
    const s = createDataTimeScheduler({ trigger: async (r) => void calls.push(r.nowTs) });
    for (const ts of ['2023-01-16T12:00:00Z', '2023-01-16T12:10:00Z', '2023-01-16T12:30:00Z', '2023-01-16T12:05:00Z', '2023-01-16T13:01:00Z']) {
      await s.observe(ts);
    }
    expect(calls).toEqual(['2023-01-16T12:00:00.000Z', '2023-01-16T12:30:00.000Z', '2023-01-16T13:01:00.000Z']);
  });
});

describe('createSerialRunner', () => {
  it('never overlaps runs and coalesces triggers into the newest request', async () => {
    const order: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let active = 0;
    let maxActive = 0;
    const runner = createSerialRunner(async (req) => {
      active++;
      maxActive = Math.max(maxActive, active);
      if (req.nowTs === 'a') await gate;
      order.push(req.nowTs);
      active--;
    }, () => undefined);
    void runner.trigger({ nowTs: 'a', reason: 'manual' });
    void runner.trigger({ nowTs: 'b', reason: 'manual' });
    void runner.trigger({ nowTs: 'c', reason: 'manual' });
    release();
    await runner.idle();
    expect(order).toEqual(['a', 'c']);
    expect(maxActive).toBe(1);
  });

  it('reports a failing run and keeps working', async () => {
    const errors: string[] = [];
    const runner = createSerialRunner(async (req) => {
      if (req.nowTs === 'bad') throw new Error('boom');
    }, (err, req) => errors.push(`${req.nowTs}:${(err as Error).message}`));
    await runner.trigger({ nowTs: 'bad', reason: 'manual' });
    await runner.trigger({ nowTs: 'good', reason: 'manual' });
    expect(errors).toEqual(['bad:boom']);
  });
});

describe('POST /admin/run-prediction', () => {
  const runs: string[] = [];
  const handler = createRunPredictionHandler({
    adminApiKey: 'admin-secret',
    now: () => new Date('2026-12-19T15:00:00Z'),
    run: async (nowTs) => {
      runs.push(nowTs);
      return runPrediction({ repo: createMemoryRepo(), fieldId: 'field-1', log: silentLog }, { nowTs, reason: 'manual' });
    },
  });

  it('runs the prediction stub with the admin key', async () => {
    const res = await handler(httpEvent('POST', '/admin/run-prediction', { headers: { 'x-admin-key': 'admin-secret' } }));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).result).toEqual({ fieldId: 'field-1', nowTs: '2026-12-19T15:00:00.000Z', reason: 'manual', status: 'no-op' });
  });

  it('accepts an explicit data-time instant for replays', async () => {
    const res = await handler(httpEvent('POST', '/admin/run-prediction', { headers: { 'x-admin-key': 'admin-secret' }, body: { nowTs: '2023-01-16T15:00:00Z' } }));
    expect(JSON.parse(res.body).result.nowTs).toBe('2023-01-16T15:00:00.000Z');
  });

  it('refuses a wrong key, a missing key, and any key when none is configured', async () => {
    expect((await handler(httpEvent('POST', '/admin/run-prediction', { headers: { 'x-admin-key': 'nope' } }))).statusCode).toBe(401);
    expect((await handler(httpEvent('POST', '/admin/run-prediction'))).statusCode).toBe(401);
    const unconfigured = createRunPredictionHandler({ now: () => new Date(), run: async () => undefined });
    expect((await unconfigured(httpEvent('POST', '/admin/run-prediction', { headers: { 'x-admin-key': '' } }))).statusCode).toBe(401);
  });

  it('rejects unknown body fields', async () => {
    const res = await handler(httpEvent('POST', '/admin/run-prediction', { headers: { 'x-admin-key': 'admin-secret' }, body: { evil: 1 } }));
    expect(res.statusCode).toBe(400);
  });
});
