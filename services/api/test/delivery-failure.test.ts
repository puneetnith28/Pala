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

function setup(url: string) {
  const config = loadConfig({ DATA_MODE: 'simulated', DEVICE_API_KEYS: 'sim-farrukhabad:k', ADMIN_API_KEY: 'adm' });
  const table = loadAdvisories();
  const repo = createMemoryRepo();
  const deadLetter = createMemoryDeadLetterLog();
  const client = createTelegramClient({ token: TOKEN, baseUrl: url, minIntervalMs: 0 });
  const runtime = createLocalRuntime({
    config,
    repo,
    log: createLogger({ component: 't', sink: () => undefined }),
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
});
