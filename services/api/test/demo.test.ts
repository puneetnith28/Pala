import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createLogger, loadConfig } from '@pala/core';
import { createMemoryRepo } from '../src/repo/memory-repo';
import { createLocalRuntime } from '../src/runtime';
import { currentEvening } from '../src/services/demo';
import { httpEvent, testPrediction } from './helpers';

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const ADMIN = { 'x-admin-key': 'admin-secret-for-tests' };

function setup(mode: 'simulated' | 'replay' | 'live', opts: { memory?: boolean; deviceKey?: boolean } = {}) {
  const deviceId = mode === 'replay' ? 'replay-farrukhabad' : 'sim-farrukhabad';
  const config = loadConfig({
    DATA_MODE: mode,
    DEVICE_API_KEYS: opts.deviceKey === false ? '' : `${deviceId}:device-secret-for-tests`,
    DEVICE_ID: mode === 'live' ? 'esp32-1' : deviceId,
    ADMIN_API_KEY: 'admin-secret-for-tests',
  });
  const repo = createMemoryRepo();
  const runtime = createLocalRuntime({
    config,
    repo,
    log: createLogger({ component: 't', sink: () => undefined }),
    now: () => new Date('2026-12-19T13:00:00Z'),
    prediction: testPrediction(),
    demo: {
      site: { lat: 27.39, lon: 79.58 },
      replayDir: `${REPO_ROOT}data/replays/farrukhabad`,
      replayIndexPath: `${REPO_ROOT}docs/REPLAYS.md`,
      clearStore: opts.memory === false ? undefined : () => repo.clear(),
    },
  });
  return { runtime, repo, deviceId };
}

const post = (path: string, body?: unknown, headers: Record<string, string> = ADMIN) => httpEvent('POST', path, { body, headers });

describe('demo controller', () => {
  it('lists the scenarios publicly in simulated mode, without secrets', async () => {
    const { runtime } = setup('simulated');
    const res = await runtime.app(httpEvent('GET', '/demo'));
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.enabled).toBe(true);
    expect(body.sources.map((s: { id: string }) => s.id)).toContain('calm-clear-frost');
    expect(body.speeds).toEqual([60, 600, 'max']);
    // This runtime has no alert delivery wired, so there are no sends and no demo budget to show.
    expect(body.telegram).toEqual({ deliveryMode: 'off' });
    expect(res.body).not.toMatch(/secret/);
  });

  it('requires the admin key to start, stop or reset', async () => {
    const { runtime } = setup('simulated');
    for (const path of ['/admin/demo/start', '/admin/demo/stop', '/admin/demo/reset']) {
      expect((await runtime.app(post(path, { source: 'calm-clear-frost' }, {}))).statusCode, path).toBe(401);
      expect((await runtime.app(post(path, { source: 'calm-clear-frost' }, { 'x-admin-key': 'wrong' }))).statusCode, path).toBe(401);
    }
  });

  it("plays a full simulated night for tonight's dates and refuses a second concurrent run", async () => {
    const { runtime, repo, deviceId } = setup('simulated');
    const started = await runtime.app(post('/admin/demo/start', { source: 'calm-clear-frost', speed: 'max' }));
    expect(started.statusCode).toBe(202);
    expect(JSON.parse(started.body).state).toMatchObject({ status: 'running', source: 'calm-clear-frost', speed: 'max' });
    expect((await runtime.app(post('/admin/demo/start', { source: 'cloudy-mild', speed: 'max' }))).statusCode).toBe(409);

    await runtime.demo!.settled();
    const state = runtime.demo!.state();
    expect(state.status).toBe('finished');
    expect(state.sent).toBe(state.total);
    // Tonight's night in IST: the evening of 19 December 2026 at 18:30 IST.
    expect(currentEvening(new Date('2026-12-19T13:00:00Z'))).toBe('2026-12-19');
    expect(state.dataFromTs!.startsWith('2026-12-19T11:5')).toBe(true);
    expect((await repo.latestReadings(deviceId, 5000)).length).toBe(state.total);
    expect(await repo.latestPrediction('field-1')).toBeDefined();
    runtime.stop();
  });

  it('resets to an empty store, and five start-reset takes in a row behave identically', async () => {
    const { runtime, repo, deviceId } = setup('simulated');
    const finals: unknown[] = [];
    for (let take = 0; take < 5; take++) {
      expect((await runtime.app(post('/admin/demo/start', { source: 'calm-clear-frost', speed: 'max' }))).statusCode).toBe(202);
      await runtime.demo!.settled();
      const p = await repo.latestPrediction('field-1');
      finals.push({ min: p?.predictedMinC, risk: p?.risk, at: p?.predictedAtTs, hash: p?.inputsHash });

      const reset = await runtime.app(post('/admin/demo/reset'));
      expect(reset.statusCode).toBe(200);
      expect(JSON.parse(reset.body).state).toEqual({ status: 'idle', sent: 0, total: 0 });
      expect(await repo.latestReadings(deviceId, 10)).toEqual([]);
      expect((await runtime.app(httpEvent('GET', '/predictions/latest'))).statusCode).toBe(404);
    }
    expect(new Set(finals.map((f) => JSON.stringify(f))).size).toBe(1);
    runtime.stop();
  }, 20_000); // five full demo nights; slower than the 5 s default on a loaded machine

  it('stops a paced run promptly', async () => {
    const { runtime } = setup('simulated');
    await runtime.app(post('/admin/demo/start', { source: 'calm-clear-frost', speed: 60 }));
    await new Promise((r) => setTimeout(r, 50));
    const t0 = Date.now();
    const res = await runtime.app(post('/admin/demo/stop'));
    expect(Date.now() - t0).toBeLessThan(500);
    expect(JSON.parse(res.body).state.status).toBe('stopped');
    expect(runtime.demo!.state().sent).toBeLessThan(5);
    runtime.stop();
  });

  it('validates the start request', async () => {
    const { runtime } = setup('simulated');
    expect((await runtime.app(post('/admin/demo/start', { source: 'no-such-night', speed: 60 }))).statusCode).toBe(400);
    expect((await runtime.app(post('/admin/demo/start', { source: 'calm-clear-frost', speed: 7 }))).statusCode).toBe(400);
    expect((await runtime.app(post('/admin/demo/start', { source: 'calm-clear-frost', extra: true }))).statusCode).toBe(400);
  });

  it('offers the historic replay nights in replay mode and plays one as REPLAY data', async () => {
    const { runtime, repo, deviceId } = setup('replay');
    const body = JSON.parse((await runtime.app(httpEvent('GET', '/demo'))).body);
    expect(body.sources.map((s: { id: string }) => s.id)).toEqual(['2017-01-11', '2018-01-30', '2021-12-02', '2023-01-17']);
    expect(body.sources[0].label).toMatch(/Coldest clear and calm/);
    expect((await runtime.app(post('/admin/demo/start', { source: 'calm-clear-frost', speed: 'max' }))).statusCode).toBe(400);

    expect((await runtime.app(post('/admin/demo/start', { source: '2017-01-11', speed: 'max' }))).statusCode).toBe(202);
    await runtime.demo!.settled();
    const readings = await repo.latestReadings(deviceId, 5000);
    expect(readings.length).toBeGreaterThan(600);
    expect(readings.every((r) => r.source === 'replay' && r.ts.startsWith('2017-01-1'))).toBe(true);
    runtime.stop();
  });

  it('is disabled with a live sensor, without an in-memory store, or without a device key', async () => {
    for (const [mode, opts, reason] of [
      ['live', {}, /live sensor/],
      ['simulated', { memory: false }, /in-memory store/],
      ['simulated', { deviceKey: false }, /no device key/],
    ] as const) {
      const { runtime } = setup(mode, opts);
      const body = JSON.parse((await runtime.app(httpEvent('GET', '/demo'))).body);
      expect(body.enabled).toBe(false);
      expect(body.disabledReason).toMatch(reason);
      expect(body.sources).toEqual([]);
      const res = await runtime.app(post('/admin/demo/reset'));
      expect(res.statusCode).toBe(409);
      runtime.stop();
    }
  });
});
