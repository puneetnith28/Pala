import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SYSTEM_PROMPT, createAlertDrafter, loadAdvisories } from '@pala/agent';
import { createLogger, loadConfig, thresholdsFor } from '@pala/core';
import { createAudioCache, createDryRunSender, createPlaceholderSynthesizer, createTelegramClient, createTelegramSender, type Sender } from '@pala/delivery';
import { generateNight } from '@pala/sim';
import { createMemoryRepo } from '../src/repo/memory-repo';
import { createLocalRuntime } from '../src/runtime';
import { createMemoryTraceStore } from '../src/services/agent-trace';
import { httpEvent, testPrediction } from './helpers';

/** A fake Telegram Bot API over real HTTP: records each method call; answers ok unless `refuse` lists the method. */
function startFakeTelegram(refuse: readonly string[] = []): Promise<{ server: Server; url: string; calls: { method: string; contentType: string }[] }> {
  const calls: { method: string; contentType: string }[] = [];
  const server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const method = (req.url ?? '').split('/').pop() ?? '';
      calls.push({ method, contentType: req.headers['content-type'] ?? '' });
      if (refuse.includes(method)) {
        res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: false, error_code: 400, description: 'Bad Request: wrong file type' }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, result: { message_id: calls.length } }));
    });
  });
  return new Promise((resolve) => server.listen(0, () => resolve({ server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls })));
}

const TOKEN = '123456:ABCdefGHIjklMNOpqrSTUvwxYZ_0123';
const START = '2026-12-18T12:00:00.000Z';

function runtimeWith(sender: Sender) {
  const config = loadConfig({ DATA_MODE: 'simulated', DEVICE_API_KEYS: 'sim-farrukhabad:k', ADMIN_API_KEY: 'adm' });
  const table = loadAdvisories();
  const repo = createMemoryRepo();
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
      sender,
      synth: createPlaceholderSynthesizer(),
      cache: createAudioCache(mkdtempSync(join(tmpdir(), 'pala-harness-'))),
      traceStore: createMemoryTraceStore(),
    },
  });
  return { runtime, repo };
}

async function playFrostNight(runtime: ReturnType<typeof runtimeWith>['runtime']) {
  const night = generateNight({ scenario: 'calm-clear-frost', startTs: START, durationMin: 810, seed: 4, deviceId: 'sim-farrukhabad' });
  // Wait for prediction runs between readings, as real (or 60x) pacing would allow.
  for (const { payload } of night) {
    await runtime.app(httpEvent('POST', '/readings', { body: payload, headers: { 'x-api-key': 'k' } }));
    await runtime.idle();
  }
}

describe('delivery harness: simulated frost night through the full pipeline', () => {
  let tg: Awaited<ReturnType<typeof startFakeTelegram>>;
  beforeAll(async () => {
    tg = await startFakeTelegram();
  });
  afterAll(() => new Promise<void>((r) => tg.server.close(() => r())));

  it('sends each alert once as text plus a voice note, escalates once, and never spams', async () => {
    const client = createTelegramClient({ token: TOKEN, baseUrl: tg.url, minIntervalMs: 0 });
    const { runtime, repo } = runtimeWith(createTelegramSender(client, '42'));
    await playFrostNight(runtime);

    const alerts = (await repo.listAlerts('field-1', 50)).reverse();
    const warnings = alerts.filter((a) => a.kind === 'alert' || a.kind === 'escalation');
    expect(warnings.map((a) => a.severity)).toEqual(['WATCH', 'DANGER']);
    expect(warnings.map((a) => a.kind)).toEqual(['alert', 'escalation']);
    // 27 prediction runs; only meaningful messages: first alert, updates when the minimum moved
    // by more than 1 C (outside the 45-minute cooldown), the escalation, and one all-clear.
    expect(alerts.map((a) => a.kind)).toEqual(['alert', 'update', 'escalation', 'update', 'update', 'all-clear']);
    for (let i = 1; i < alerts.length; i++) {
      const gapMin = (Date.parse(alerts[i]!.ts) - Date.parse(alerts[i - 1]!.ts)) / 60_000;
      if (alerts[i]!.kind === 'update') expect(gapMin).toBeGreaterThanOrEqual(45);
    }
    expect(alerts.every((a) => a.delivery === 'delivered' && a.channels?.text === 'sent' && a.channels?.voice === 'sent')).toBe(true);
    // Text first, then the voice note, for every message: the text still arrives if voice fails.
    const methods = tg.calls.map((c) => c.method);
    expect(methods).toEqual(alerts.flatMap(() => ['sendMessage', 'sendVoice']));
    expect(tg.calls.find((c) => c.method === 'sendVoice')!.contentType).toMatch(/multipart\/form-data/);
    // Each alert stores Telegram's message ids (text, then voice) and the send time, never the chat id or token.
    alerts.forEach((a, i) => {
      expect(a.receipts).toEqual({
        text: { messageId: 2 * i + 1, sentAt: '2026-12-19T10:00:00.000Z' },
        voice: { messageId: 2 * i + 2, sentAt: '2026-12-19T10:00:00.000Z', method: 'voice-mp3' },
      });
    });
    const stored = JSON.stringify(alerts);
    expect(stored).not.toContain(TOKEN);
    expect(stored).not.toMatch(/chat_?id/i);
    runtime.stop();
  });

  it('still delivers the text and stores the alert as partial when Telegram refuses every voice format', async () => {
    const refusing = await startFakeTelegram(['sendVoice', 'sendAudio']);
    try {
      const client = createTelegramClient({ token: TOKEN, baseUrl: refusing.url, minIntervalMs: 0 });
      const { runtime, repo } = runtimeWith(createTelegramSender(client, '42'));
      await playFrostNight(runtime);
      runtime.stop();
      const alerts = await repo.listAlerts('field-1', 50);
      expect(alerts.length).toBeGreaterThan(0);
      for (const a of alerts) expect(a).toMatchObject({ delivery: 'partial', channels: { text: 'sent', voice: 'failed' } });
      // Only the text was really sent, so only the text has a receipt.
      for (const a of alerts) {
        expect(a.receipts?.text?.messageId).toBeGreaterThan(0);
        expect(a.receipts?.voice).toBeUndefined();
      }
      // The text goes out exactly once per message, first; recovery only retries the failed voice channel.
      expect(refusing.calls.filter((c) => c.method === 'sendMessage')).toHaveLength(alerts.length);
      expect(refusing.calls[0]!.method).toBe('sendMessage');
    } finally {
      await new Promise<void>((r) => refusing.server.close(() => r()));
    }
  });

  it('dry-run records the same messages without contacting Telegram, and sends the all-clear after sunrise', async () => {
    const sender = createDryRunSender();
    const { runtime, repo } = runtimeWith(sender);
    await playFrostNight(runtime);
    // The last run of the night falls after sunrise and sends exactly one all-clear.
    const latest = (await repo.listAlerts('field-1', 1))[0]!;
    expect(latest).toMatchObject({ kind: 'all-clear', delivery: 'dry-run', severity: 'GREEN', predictedMinC: null, channels: { text: 'dry-run', voice: 'dry-run' } });
    expect(latest.placeholderAudio).toBe(true);
    // A dry run sends nothing, so it stores no receipts.
    expect((await repo.listAlerts('field-1', 50)).every((a) => a.receipts === undefined)).toBe(true);
    // A later run in the morning sends nothing more: no repeated all-clear.
    const before = sender.records.length;
    await runtime.app(httpEvent('POST', '/admin/run-prediction', { headers: { 'x-admin-key': 'adm' }, body: { nowTs: '2026-12-19T03:30:00Z' } }));
    expect(sender.records.length).toBe(before);
    const firstText = sender.records.find((r) => r.channel === 'text')!.text;
    expect(firstText).toMatchSnapshot();
    expect(firstText).toContain('ICAR-CRIDA');
    runtime.stop();
  });
});
