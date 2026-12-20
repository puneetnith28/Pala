import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SYSTEM_PROMPT, createAlertDrafter, loadAdvisories } from '@pala/agent';
import { createLogger, loadConfig, thresholdsFor } from '@pala/core';
import { createAudioCache, createDryRunSender, createPlaceholderSynthesizer } from '@pala/delivery';
import { createMemoryRepo } from '../src/repo/memory-repo';
import { createLocalRuntime } from '../src/runtime';
import { createMemoryTraceStore } from '../src/services/agent-trace';
import { httpEvent, testPrediction } from './helpers';

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const ADMIN = { 'x-admin-key': 'admin-secret-for-tests' };

/** A simulated (or replay) runtime with alerting, so a demo take can stop once a level is announced. */
function setup(mode: 'simulated' | 'replay' = 'simulated') {
  const deviceId = mode === 'replay' ? 'replay-farrukhabad' : 'sim-farrukhabad';
  const config = loadConfig({ DATA_MODE: mode, DEVICE_API_KEYS: `${deviceId}:device-key`, DEVICE_ID: deviceId, ADMIN_API_KEY: 'admin-secret-for-tests' });
  const table = loadAdvisories();
  const repo = createMemoryRepo();
  const runtime = createLocalRuntime({
    config,
    repo,
    log: createLogger({ component: 't', sink: () => undefined }),
    now: () => new Date('2026-12-19T13:00:00Z'),
    prediction: testPrediction(),
    alerting: {
      field: { fieldId: 'field-1', siteName: 'Farrukhabad, Uttar Pradesh', crop: 'potato', advisoryRegion: 'Western Uttar Pradesh' },
      thresholds: thresholdsFor('potato'),
      table,
      drafter: createAlertDrafter({ table, systemPrompt: SYSTEM_PROMPT }),
      sender: createDryRunSender(),
      synth: createPlaceholderSynthesizer(),
      cache: createAudioCache(mkdtempSync(join(tmpdir(), 'pala-until-'))),
      traceStore: createMemoryTraceStore(),
    },
    demo: {
      site: { lat: 27.39, lon: 79.58 },
      replayDir: `${REPO_ROOT}data/replays/farrukhabad`,
      replayIndexPath: `${REPO_ROOT}docs/REPLAYS.md`,
      clearStore: () => repo.clear(),
    },
  });
  return { runtime, repo };
}

const start = (body: unknown) => httpEvent('POST', '/admin/demo/start', { body, headers: ADMIN });

describe('demo take that stops once a level is announced', () => {
  it('stops right after the DANGER escalation, even at max speed, and keeps the night on screen', async () => {
    const { runtime, repo } = setup();
    const res = await runtime.app(start({ source: 'calm-clear-frost', speed: 'max', until: 'DANGER' }));
    expect(res.statusCode).toBe(202);
    await runtime.demo!.settled();

    const state = runtime.demo!.state();
    expect(state).toMatchObject({ status: 'stopped', until: 'DANGER' });
    expect(state.sent).toBeLessThan(state.total);
    const newest = (await repo.listAlerts('field-1', 1))[0]!;
    expect(newest).toMatchObject({ kind: 'escalation', severity: 'DANGER' });
    // The prediction on screen still belongs to the night being played, not the next evening.
    expect((await repo.latestPrediction('field-1'))!.inputs.sunsetTs.startsWith('2026-12-19')).toBe(true);
    runtime.stop();
  });

  it('stops at the first WATCH alert when asked for WATCH', async () => {
    const { runtime, repo } = setup();
    await runtime.app(start({ source: 'calm-clear-frost', speed: 'max', until: 'WATCH' }));
    await runtime.demo!.settled();
    expect(runtime.demo!.state().status).toBe('stopped');
    expect((await repo.listAlerts('field-1', 5)).map((a) => `${a.kind} ${a.severity}`)).toEqual(['alert WATCH']);
    runtime.stop();
  });

  it('finishes the night when the level never comes, and rejects unknown levels', async () => {
    const { runtime } = setup();
    await runtime.app(start({ source: 'cloudy-mild', speed: 'max', until: 'DANGER' }));
    await runtime.demo!.settled();
    expect(runtime.demo!.state().status).toBe('finished');
    expect((await runtime.app(start({ source: 'cloudy-mild', speed: 'max', until: 'GREEN' }))).statusCode).toBe(400);
    runtime.stop();
  });

  it('does not stop at once on a previous take\'s DANGER when started without a reset', async () => {
    const { runtime } = setup();
    await runtime.app(start({ source: 'calm-clear-frost', speed: 'max', until: 'DANGER' }));
    await runtime.demo!.settled();
    const first = runtime.demo!.state().sent;
    await runtime.app(start({ source: 'windy-no-frost', speed: 'max', until: 'DANGER' }));
    await runtime.demo!.settled();
    // The old DANGER is not news: the windy night plays on instead of stopping after one reading.
    expect(runtime.demo!.state().sent).toBeGreaterThan(1);
    expect(first).toBeGreaterThan(1);
    runtime.stop();
  });

  it.each([
    ['simulated', 'calm-clear-frost'],
    ['replay', '2017-01-11'],
  ] as const)('fires the same fresh alerts on every %s take after a reset (%s)', async (mode, source) => {
    const { runtime, repo } = setup(mode);
    const takes: string[][] = [];
    for (let take = 0; take < 3; take++) {
      expect((await runtime.app(start({ source, speed: 'max' }))).statusCode).toBe(202);
      await runtime.demo!.settled();
      const alerts = (await repo.listAlerts('field-1', 50)).reverse();
      takes.push(alerts.map((a) => `${a.kind}:${a.severity}`));
      expect((await runtime.app(httpEvent('POST', '/admin/demo/reset', { headers: ADMIN }))).statusCode).toBe(200);
      expect(await repo.listAlerts('field-1', 50)).toEqual([]);
    }
    // Every take opens with a first alert: the reset forgot the previous take's confirmed risk.
    expect(takes[0]![0]).toMatch(/^alert:(WATCH|DANGER)$/);
    expect(takes[1]).toEqual(takes[0]);
    expect(takes[2]).toEqual(takes[0]);
    runtime.stop();
  });
});
