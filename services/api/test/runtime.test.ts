import { describe, expect, it } from 'vitest';
import { createLogger, loadConfig } from '@pala/core';
import { generateNight } from '@pala/sim';
import { createMemoryRepo } from '../src/repo/memory-repo';
import { createLocalRuntime } from '../src/runtime';
import { httpEvent, testPrediction } from './helpers';

describe('local runtime scheduling', () => {
  it('triggers prediction runs from data time as a simulated night is ingested', async () => {
    const lines: string[] = [];
    const log = createLogger({ component: 'test', sink: (l) => lines.push(l) });
    const config = loadConfig({ DATA_MODE: 'simulated', DEVICE_API_KEYS: 'sim-farrukhabad:k', ADMIN_API_KEY: 'adm' });
    const runtime = createLocalRuntime({ config, repo: createMemoryRepo(), log, now: () => new Date('2026-12-19T10:00:00Z'), prediction: testPrediction() });

    const night = generateNight({ scenario: 'calm-clear-frost', startTs: '2026-12-18T12:00:00.000Z', durationMin: 120, seed: 1, deviceId: 'sim-farrukhabad' });
    for (const { payload } of night) {
      await runtime.app(httpEvent('POST', '/readings', { body: payload, headers: { 'x-api-key': 'k' } }));
    }
    await runtime.idle();
    const runs = lines.map((l) => JSON.parse(l)).filter((e) => e.msg === 'prediction stored').map((e) => e.nowTs);
    // 12:00 to 14:00 data time crosses buckets at 12:00, 12:30, 13:00, 13:30 and 14:00.
    expect(runs).toEqual([
      '2026-12-18T12:00:00.000Z',
      '2026-12-18T12:30:00.000Z',
      '2026-12-18T13:00:00.000Z',
      '2026-12-18T13:30:00.000Z',
      '2026-12-18T14:00:00.000Z',
    ]);
    runtime.stop();
  });

  it('exposes the manual admin trigger', async () => {
    const config = loadConfig({ DATA_MODE: 'replay', ADMIN_API_KEY: 'adm' });
    const runtime = createLocalRuntime({ config, repo: createMemoryRepo(), log: createLogger({ component: 't', sink: () => undefined }), now: () => new Date('2026-12-19T10:00:00Z'), prediction: testPrediction() });
    const res = await runtime.app(httpEvent('POST', '/admin/run-prediction', { headers: { 'x-admin-key': 'adm' }, body: { nowTs: '2023-01-16T15:00:00Z' } }));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).result).toMatchObject({ nowTs: '2023-01-16T15:00:00.000Z', reason: 'manual' });
  });

  it('with external scheduling (Lambda) starts no timer and runs one wall-clock prediction per scheduled call', async () => {
    const lines: string[] = [];
    const log = createLogger({ component: 'test', sink: (l) => lines.push(l) });
    const config = loadConfig({ DATA_MODE: 'live', DEVICE_API_KEYS: 'pala-dev-1:a-long-enough-test-device-key-0123' });
    const repo = createMemoryRepo();
    const runtime = createLocalRuntime({ config, repo, log, now: () => new Date('2026-12-19T20:00:00Z'), prediction: testPrediction(), scheduling: 'external', intervalMin: 0.0001 });
    await new Promise((r) => setTimeout(r, 50)); // a 6 ms in-process timer would have fired by now
    expect(lines.some((l) => l.includes('prediction stored'))).toBe(false);

    await runtime.runScheduled('2026-12-19T20:00:00.000Z');
    const runs = lines.map((l) => JSON.parse(l)).filter((e) => e.msg === 'prediction stored');
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ nowTs: '2026-12-19T20:00:00.000Z', reason: 'interval' });
    runtime.stop();
  });

  it('rejects a scheduled run that fails, instead of only logging it', async () => {
    const config = loadConfig({ DATA_MODE: 'live' });
    const repo = { ...createMemoryRepo(), queryReadings: async () => Promise.reject(new Error('table unavailable')) };
    const runtime = createLocalRuntime({ config, repo, log: createLogger({ component: 't', sink: () => undefined }), now: () => new Date('2026-12-19T20:00:00Z'), prediction: testPrediction(), scheduling: 'external' });
    await expect(runtime.runScheduled('2026-12-19T20:00:00.000Z')).rejects.toThrow('table unavailable');
    runtime.stop();
  });
});
