import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SYSTEM_PROMPT, createAlertDrafter, loadAdvisories } from '@pala/agent';
import { ApiStatusSchema, createLogger, loadConfig, thresholdsFor } from '@pala/core';
import { createAudioCache, createDryRunSender, createPlaceholderSynthesizer } from '@pala/delivery';
import { createMemoryRepo } from '../src/repo/memory-repo';
import { createLocalRuntime } from '../src/runtime';
import { httpEvent, testPrediction } from './helpers';

const SECRET_ENV = {
  DATA_MODE: 'simulated',
  DEVICE_API_KEYS: 'sim-farrukhabad:device-secret-key',
  ADMIN_API_KEY: 'admin-secret-key',
  TELEGRAM_BOT_TOKEN: '123456:ABCdefGHIjklMNOpqrSTUvwxYZ_0123',
  TELEGRAM_CHAT_ID: '987654321',
};

const forecastHours = [
  { ts: '2026-12-18T12:00:00.000Z', tempC: 14 },
  { ts: '2026-12-18T18:00:00.000Z', tempC: 6 },
  { ts: '2026-12-19T01:00:00.000Z', tempC: 3.5 },
  { ts: '2026-12-19T09:00:00.000Z', tempC: 15 },
];

function runtime(withAlerting = true, getForecast: () => Promise<typeof forecastHours | undefined> = async () => forecastHours) {
  const config = loadConfig(SECRET_ENV);
  const table = loadAdvisories();
  return createLocalRuntime({
    config,
    repo: createMemoryRepo(),
    log: createLogger({ component: 't', sink: () => undefined }),
    now: () => new Date('2026-12-18T15:00:00Z'),
    prediction: testPrediction(getForecast),
    alerting: withAlerting
      ? {
          field: { fieldId: 'field-1', siteName: 'Farrukhabad, Uttar Pradesh', crop: 'potato', advisoryRegion: 'Western Uttar Pradesh' },
          thresholds: thresholdsFor('potato'),
          table,
          drafter: createAlertDrafter({ table, systemPrompt: SYSTEM_PROMPT }),
          sender: createDryRunSender(),
          synth: createPlaceholderSynthesizer(),
          cache: createAudioCache(mkdtempSync(join(tmpdir(), 'pala-dash-'))),
        }
      : undefined,
  });
}

describe('dashboard routes', () => {
  it('GET /status labels the data mode and site, and carries no secrets', async () => {
    const res = await runtime().app(httpEvent('GET', '/status'));
    expect(res.statusCode).toBe(200);
    const status = ApiStatusSchema.parse(JSON.parse(res.body));
    expect(status).toMatchObject({
      dataMode: 'simulated',
      badge: 'SIMULATED',
      fieldId: 'field-1',
      deviceId: 'sim-farrukhabad',
      site: { name: 'Farrukhabad, Uttar Pradesh', crop: 'potato' },
      thresholds: { watchC: 4, dangerC: 2, verified: false },
      deliveryMode: 'dry-run',
      serverTime: '2026-12-18T15:00:00.000Z',
    });
    for (const secret of ['device-secret-key', 'admin-secret-key', SECRET_ENV.TELEGRAM_BOT_TOKEN, SECRET_ENV.TELEGRAM_CHAT_ID]) {
      expect(res.body).not.toContain(secret);
    }
  });

  it('GET /status reports delivery off when the server runs without alerting', async () => {
    const res = await runtime(false).app(httpEvent('GET', '/status'));
    expect(JSON.parse(res.body)).toMatchObject({ deliveryMode: 'off' });
    expect(JSON.parse(res.body).site).toBeUndefined();
  });

  it('GET /forecast returns only the hours inside the night window', async () => {
    const res = await runtime().app(httpEvent('GET', '/forecast', { query: { from: '2026-12-18T11:50:00Z', to: '2026-12-19T01:40:00Z' } }));
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.available).toBe(true);
    expect(body.hours.map((h: { ts: string }) => h.ts)).toEqual(['2026-12-18T12:00:00.000Z', '2026-12-18T18:00:00.000Z', '2026-12-19T01:00:00.000Z']);
  });

  it('GET /forecast reports unavailable for a historic replay night instead of showing an unrelated forecast', async () => {
    const res = await runtime().app(httpEvent('GET', '/forecast', { query: { from: '2023-01-16T11:50:00Z', to: '2023-01-17T01:40:00Z' } }));
    expect(JSON.parse(res.body)).toMatchObject({ available: false, hours: [] });
  });

  it('GET /forecast degrades to unavailable when the forecast source fails', async () => {
    const failing = runtime(true, async () => {
      throw new Error('network down');
    });
    const res = await failing.app(httpEvent('GET', '/forecast', { query: { from: '2026-12-18T11:50:00Z', to: '2026-12-19T01:40:00Z' } }));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ available: false });
  });

  it('GET /forecast validates the window', async () => {
    const app = runtime().app;
    expect((await app(httpEvent('GET', '/forecast', { query: { from: '2026-12-19T00:00:00Z', to: '2026-12-18T00:00:00Z' } }))).statusCode).toBe(400);
    expect((await app(httpEvent('GET', '/forecast', { query: { from: '2026-12-15T00:00:00Z', to: '2026-12-18T00:00:00Z' } }))).statusCode).toBe(400);
    expect((await app(httpEvent('GET', '/forecast', { query: { from: 'yesterday', to: '2026-12-18T00:00:00Z' } }))).statusCode).toBe(400);
  });

  it('GET /advisories lists cited actions with their sources and verification state', async () => {
    const res = await runtime().app(httpEvent('GET', '/advisories'));
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.count).toBeGreaterThan(0);
    const potato = body.items.find((a: { id: string }) => a.id === 'potato-smoke-light-irrigation-wup');
    expect(potato.source.url).toMatch(/^https:\/\//);
    expect(potato.verification).toHaveProperty('humanReviewed');
    expect(potato.actionHi).toMatch(/[\u0900-\u097F]/);
  });
});
