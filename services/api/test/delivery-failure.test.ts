import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SYSTEM_PROMPT, createAlertDrafter, loadAdvisories } from '@pala/agent';
import { createLogger, loadConfig, thresholdsFor } from '@pala/core';
import { createAudioCache, createMemoryDeadLetterLog, createPlaceholderSynthesizer, createTelegramClient, createTelegramSender } from '@pala/delivery';
import { generateNight } from '@pala/sim';
import { createMemoryRepo } from '../src/repo/memory-repo';
import type { Repo } from '../src/repo/repo';
import { createLocalRuntime } from '../src/runtime';
import { MAX_DELIVERY_ATTEMPTS } from '../src/services/alerting';
import { httpEvent, testPrediction } from './helpers';

/** A fake Telegram Bot API that answers 503 while `down` is set, and ok otherwise. */
function startFlakyTelegram() {
  const state = { down: true, calls: [] as { method: string; ok: boolean }[] };
  const server: Server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const method = (req.url ?? '').split('/').pop() ?? '';
      state.calls.push({ method, ok: !state.down });
      if (state.down) {
        res.writeHead(503, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: false, error_code: 503, description: 'Service Unavailable' }));
      } else {
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, result: { message_id: state.calls.length } }));
      }
    });
  });
  return new Promise<{ server: Server; url: string; state: typeof state }>((resolve) =>
    server.listen(0, () => resolve({ server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, state })),
  );
}

const TOKEN = '123456:ABCdefGHIjklMNOpqrSTUvwxYZ_0123';
/** Prediction runs in the 810-minute test night (one per 30 min of data time). */
const RUNS_PER_TEST_NIGHT = 28;

/** A fake Bot API that refuses every call with one fixed error (e.g. 403, the bot was blocked). */
function startRefusingTelegram(status: number, description: string) {
  const calls: string[] = [];
  const server: Server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      calls.push((req.url ?? '').split('/').pop() ?? '');
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: false, error_code: status, description }));
    });
  });
  return new Promise<{ server: Server; url: string; calls: string[] }>((resolve) =>
    server.listen(0, () => resolve({ server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls })),
  );
}

function setup(url: string, opts: { repo?: Repo; logs?: string[] } = {}) {
  const config = loadConfig({ DATA_MODE: 'simulated', DEVICE_API_KEYS: 'sim-farrukhabad:k', ADMIN_API_KEY: 'adm' });
  const table = loadAdvisories();
  const repo = opts.repo ?? createMemoryRepo();
  const deadLetter = createMemoryDeadLetterLog();
  const client = createTelegramClient({ token: TOKEN, baseUrl: url, minIntervalMs: 0 });
  const runtime = createLocalRuntime({
    config,
    repo,
    log: createLogger({ component: 't', sink: (line) => void opts.logs?.push(line) }),
    now: () => new Date('2026-12-19T10:00:00Z'),
    prediction: testPrediction(),
    alerting: {
      field: { fieldId: 'field-1', siteName: 'Farrukhabad, Uttar Pradesh', crop: 'potato', advisoryRegion: 'Western Uttar Pradesh' },
      thresholds: thresholdsFor('potato'),
      table,
      drafter: createAlertDrafter({ table, systemPrompt: SYSTEM_PROMPT }),
      sender: createTelegramSender(client, '42'),
      synth: createPlaceholderSynthesizer(),
      cache: createAudioCache(mkdtempSync(join(tmpdir(), 'pala-fail-'))),
      deadLetter,
      retry: { attempts: 2, sleep: async () => undefined },
    },
  });
  return { runtime, repo, deadLetter };
}

async function playNight(runtime: ReturnType<typeof setup>['runtime'], afterEach?: () => Promise<void>) {
  const night = generateNight({ scenario: 'calm-clear-frost', startTs: '2026-12-18T12:00:00.000Z', durationMin: 810, seed: 4, deviceId: 'sim-farrukhabad' });
  for (const { payload } of night) {
    await runtime.app(httpEvent('POST', '/readings', { body: payload, headers: { 'x-api-key': 'k' } }));
    await runtime.idle();
    await afterEach?.();
  }
}

describe('delivery failure handling through the full pipeline', () => {
  let tg: Awaited<ReturnType<typeof startFlakyTelegram>> | undefined;
  afterEach(() => new Promise<void>((r) => (tg ? tg.server.close(() => r()) : r())));

  it('records a failed alert and its dead letters, then recovers it on the next run once Telegram is back', async () => {
    tg = await startFlakyTelegram();
    const { runtime, repo, deadLetter } = setup(tg.url);
    const state = tg.state;
    await playNight(runtime, async () => {
      if (!state.down) return;
      const first = (await repo.listAlerts('field-1', 1))[0];
      if (first) {
        expect(first).toMatchObject({ kind: 'alert', delivery: 'failed', channels: { text: 'failed', voice: 'failed' }, attempts: 1 });
        expect(first.lastError).toMatch(/503/);
        expect(first.receipts).toBeUndefined(); // nothing reached Telegram yet
        state.down = false; // the outage ends; the next run recovers the alert
      }
    });

    expect(deadLetter.entries.map((e) => e.channel).sort()).toEqual(['text', 'voice']);
    expect(deadLetter.entries.every((e) => e.attempts === 1 && e.fieldId === 'field-1')).toBe(true);
    // No secrets in the dead-letter log.
    expect(JSON.stringify(deadLetter.entries)).not.toContain(TOKEN);

    const alerts = (await repo.listAlerts('field-1', 50)).reverse();
    const first = alerts[0]!;
    expect(first).toMatchObject({ kind: 'alert', delivery: 'delivered', channels: { text: 'sent', voice: 'sent' }, attempts: 2 });
    // The recovered alert carries the receipts of the re-send.
    expect(first.receipts?.text?.messageId).toBeGreaterThan(0);
    expect(first.receipts?.voice?.messageId).toBeGreaterThan(0);
    expect(alerts.every((a) => a.delivery === 'delivered')).toBe(true);
    runtime.stop();
  });

  it('caps re-sends during a long outage, so a dead channel never causes a retry storm', async () => {
    tg = await startFlakyTelegram();
    const { runtime, repo, deadLetter } = setup(tg.url);
    await playNight(runtime);

    const alerts = await repo.listAlerts('field-1', 50);
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts.every((a) => a.delivery === 'failed')).toBe(true);
    expect(alerts.every((a) => (a.attempts ?? 1) <= MAX_DELIVERY_ATTEMPTS)).toBe(true);
    // Only the newest message of the night is ever re-sent, so each run adds at most one attempt.
    const reSends = alerts.reduce((n, a) => n + (a.attempts ?? 1) - 1, 0);
    expect(reSends).toBeGreaterThan(0);
    expect(reSends).toBeLessThanOrEqual(RUNS_PER_TEST_NIGHT);
    // Each attempt of each alert leaves one dead letter per channel, and no more.
    const totalAttempts = alerts.reduce((n, a) => n + (a.attempts ?? 1), 0);
    expect(deadLetter.entries).toHaveLength(totalAttempts * 2);
    runtime.stop();
  });

  it('re-sends only the newest message of the night, never one a later message replaced', async () => {
    tg = await startFlakyTelegram();
    const { runtime, repo } = setup(tg.url);
    const state = tg.state;
    // Telegram stays down until the night has escalated to DANGER, then comes back.
    await playNight(runtime, async () => {
      if (state.down && (await repo.listAlerts('field-1', 1))[0]?.kind === 'escalation') state.down = false;
    });
    const alerts = (await repo.listAlerts('field-1', 50)).reverse();
    const escalation = alerts.findIndex((a) => a.kind === 'escalation');
    expect(escalation).toBeGreaterThan(0);
    // The stale WATCH messages from the outage stay failed: the farmer never gets them late.
    expect(alerts.slice(0, escalation).every((a) => a.delivery === 'failed')).toBe(true);
    // The DANGER escalation, still current when Telegram returned, was recovered.
    expect(alerts[escalation]).toMatchObject({ delivery: 'delivered', severity: 'DANGER' });
    runtime.stop();
  });
  it('records a blocked chat as failed, never re-sends to it, and keeps every prediction run', async () => {
    const blocked = await startRefusingTelegram(403, 'Forbidden: bot was blocked by the user');
    try {
      const logs: string[] = [];
      const { runtime, repo, deadLetter } = setup(blocked.url, { logs });
      await playNight(runtime);
      runtime.stop();
      const alerts = await repo.listAlerts('field-1', 50);
      expect(alerts.length).toBeGreaterThan(0);
      for (const a of alerts) {
        expect(a).toMatchObject({ delivery: 'failed', channels: { text: 'failed', voice: 'failed' }, failures: { text: 'blocked', voice: 'blocked' }, attempts: 1 });
        expect(a.receipts).toBeUndefined();
      }
      // One sendMessage per alert and nothing else: no retries, no voice note, no recovery re-sends.
      expect(blocked.calls).toEqual(alerts.map(() => 'sendMessage'));
      expect(deadLetter.entries).toHaveLength(alerts.length * 2);
      // The prediction loop carried on to the end of the night.
      expect((await repo.latestPrediction('field-1'))?.predictedAtTs).toBe('2026-12-19T01:30:00.000Z');
      expect(logs.join('\n')).not.toContain(TOKEN);
    } finally {
      await new Promise<void>((r) => blocked.server.close(() => r()));
    }
  });

  it('never stops the prediction loop when storing a delivery outcome throws', async () => {
    const tg = await startRefusingTelegram(500, 'Internal Server Error');
    try {
      const inner = createMemoryRepo();
      const repo: Repo = { ...inner, putAlert: async () => { throw new Error('table unavailable'); } };
      const logs: string[] = [];
      const { runtime } = setup(tg.url, { repo, logs });
      await playNight(runtime);
      runtime.stop();
      expect(logs.some((l) => l.includes('alerting failed; prediction kept'))).toBe(true);
      expect((await inner.latestPrediction('field-1'))?.predictedAtTs).toBe('2026-12-19T01:30:00.000Z');
    } finally {
      await new Promise<void>((r) => tg.server.close(() => r()));
    }
  });
});
