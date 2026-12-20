import { mkdtempSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SYSTEM_PROMPT, createAlertDrafter, loadAdvisories } from '@pala/agent';
import { createLogger, loadConfig, thresholdsFor } from '@pala/core';
import { createAudioCache, createDemoSendGuard, createPlaceholderSynthesizer, createTelegramClient, createTelegramSender } from '@pala/delivery';
import { demoSendGuardFor } from '../src/delivery-setup';
import { createMemoryRepo } from '../src/repo/memory-repo';
import { createLocalRuntime } from '../src/runtime';
import { createMemoryTraceStore } from '../src/services/agent-trace';
import { httpEvent, testPrediction } from './helpers';

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const ADMIN = { 'x-admin-key': 'admin-secret-for-tests' };
const TOKEN = '123456:ABCdefGHIjklMNOpqrSTUvwxYZ_0123';

let fake: { server: Server; url: string; methods: string[] };
beforeAll(async () => {
  const methods: string[] = [];
  const server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      methods.push((req.url ?? '').split('/').pop() ?? '');
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, result: { message_id: methods.length } }));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  fake = { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, methods };
});
afterAll(() => new Promise<void>((r) => fake.server.close(() => r())));

function setup(perHour: number) {
  const config = loadConfig({ DATA_MODE: 'simulated', DEVICE_API_KEYS: 'sim-farrukhabad:device-key', DEVICE_ID: 'sim-farrukhabad', ADMIN_API_KEY: 'admin-secret-for-tests' });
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
      sender: createTelegramSender(createTelegramClient({ token: TOKEN, baseUrl: fake.url, minIntervalMs: 0 }), '42'),
      synth: createPlaceholderSynthesizer(),
      cache: createAudioCache(mkdtempSync(join(tmpdir(), 'pala-demo-safe-'))),
      traceStore: createMemoryTraceStore(),
      demoSendGuard: createDemoSendGuard({ perHour }),
    },
    demo: { site: { lat: 27.39, lon: 79.58 }, replayDir: `${REPO_ROOT}data/replays/farrukhabad`, replayIndexPath: `${REPO_ROOT}docs/REPLAYS.md`, clearStore: () => repo.clear() },
  });
  return { runtime, repo };
}

async function take(runtime: ReturnType<typeof setup>['runtime'], repo: ReturnType<typeof setup>['repo']) {
  expect((await runtime.app(httpEvent('POST', '/admin/demo/start', { body: { source: 'calm-clear-frost', speed: 'max' }, headers: ADMIN }))).statusCode).toBe(202);
  await runtime.demo!.settled();
  const alerts = (await repo.listAlerts('field-1', 50)).reverse();
  expect((await runtime.app(httpEvent('POST', '/admin/demo/reset', { headers: ADMIN }))).statusCode).toBe(200);
  return alerts;
}

describe('demo-safe mode with real (live) delivery', () => {
  it('sends only the story messages of the first take for real, and keeps every later take a dry run', async () => {
    fake.methods.length = 0;
    const { runtime, repo } = setup(3);

    const first = await take(runtime, repo);
    // The notification policy is unchanged: same messages, same order, cooldown respected.
    expect(first.map((a) => a.kind)).toEqual(['alert', 'update', 'escalation', 'update', 'update', 'all-clear']);
    expect(first.filter((a) => a.delivery === 'delivered').map((a) => a.kind)).toEqual(['alert', 'escalation', 'all-clear']);
    expect(first.filter((a) => a.kind === 'update').every((a) => a.delivery === 'dry-run')).toBe(true);
    expect(fake.methods).toEqual(['sendMessage', 'sendVoice', 'sendMessage', 'sendVoice', 'sendMessage', 'sendVoice']);

    for (let i = 0; i < 2; i++) {
      const again = await take(runtime, repo);
      expect(again.map((a) => a.kind)).toEqual(first.map((a) => a.kind));
      expect(again.every((a) => a.delivery === 'dry-run')).toBe(true);
    }
    expect(fake.methods).toHaveLength(6);
    runtime.stop();
  });

  it('shows the remaining demo send budget, which a reset does not refill', async () => {
    fake.methods.length = 0;
    const { runtime, repo } = setup(3);
    const budget = async () => JSON.parse((await runtime.app(httpEvent('GET', '/demo'))).body).telegram;
    expect(await budget()).toEqual({ deliveryMode: 'live', demoBudget: { perHour: 3, remaining: 3 } });
    await take(runtime, repo); // takes end with a reset
    const after = await budget();
    expect(after.demoBudget).toMatchObject({ perHour: 3, remaining: 0 });
    expect(Date.parse(after.demoBudget.nextFreeAt)).toBeGreaterThan(Date.now() + 59 * 60_000);
    expect(JSON.stringify(after)).not.toContain(TOKEN);
    runtime.stop();
  });

  it('sends nothing real when the demo budget is zero', async () => {
    fake.methods.length = 0;
    const { runtime, repo } = setup(0);
    const alerts = await take(runtime, repo);
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts.every((a) => a.delivery === 'dry-run')).toBe(true);
    expect(fake.methods).toEqual([]);
    runtime.stop();
  });
});

describe('when demo-safe mode applies', () => {
  const base = { DEVICE_API_KEYS: 'd:device-secret-for-tests-x', ADMIN_API_KEY: 'admin-secret-for-tests-x', TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: '42' };
  it('guards live delivery on simulated and replayed data', () => {
    expect(demoSendGuardFor(loadConfig({ ...base, DATA_MODE: 'simulated', DELIVERY_MODE: 'live' }))).toBeDefined();
    expect(demoSendGuardFor(loadConfig({ ...base, DATA_MODE: 'replay', DELIVERY_MODE: 'live' }))).toBeDefined();
  });

  it('never limits a live sensor, and is not needed for dry runs', () => {
    expect(demoSendGuardFor(loadConfig({ ...base, DATA_MODE: 'live', DEVICE_ID: 'd', DELIVERY_MODE: 'live' }))).toBeUndefined();
    expect(demoSendGuardFor(loadConfig({ ...base, DATA_MODE: 'simulated', DELIVERY_MODE: 'dry-run' }))).toBeUndefined();
  });

  it('reads the hourly budget from DEMO_LIVE_SENDS_PER_HOUR (default 3) and rejects bad values', () => {
    expect(demoSendGuardFor(loadConfig({ ...base, DATA_MODE: 'simulated', DELIVERY_MODE: 'live' }))!.remaining()).toBe(3);
    expect(demoSendGuardFor(loadConfig({ ...base, DATA_MODE: 'simulated', DELIVERY_MODE: 'live', DEMO_LIVE_SENDS_PER_HOUR: '1' }))!.remaining()).toBe(1);
    expect(() => loadConfig({ ...base, DATA_MODE: 'simulated', DEMO_LIVE_SENDS_PER_HOUR: '-2' })).toThrow();
    expect(() => loadConfig({ ...base, DATA_MODE: 'simulated', DEMO_LIVE_SENDS_PER_HOUR: '50' })).toThrow();
  });
});
