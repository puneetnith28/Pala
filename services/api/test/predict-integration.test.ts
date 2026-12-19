import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PredictionSchema, createLogger, loadConfig, loadForecastFixture, parseNightsCsv, type Prediction } from '@pala/core';
import { buildReplay, parseHourlyCsv } from '@pala/sim';
import { createMemoryRepo } from '../src/repo/memory-repo';
import { createLocalRuntime } from '../src/runtime';
import { httpEvent, testPrediction } from './helpers';

const root = (p: string) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));
const EVENING = '2017-01-11';

describe('prediction engine wired into the API (replayed historic night)', () => {
  it('produces stored, schema-valid predictions as the replay unfolds and serves the latest', async () => {
    const lines: string[] = [];
    const config = loadConfig({ DATA_MODE: 'replay', DEVICE_API_KEYS: 'replay-farrukhabad:k', ADMIN_API_KEY: 'adm' });
    const forecast = loadForecastFixture(root(`data/fixtures/forecast-farrukhabad-${EVENING}.json`)).hours;
    const repo = createMemoryRepo();
    const runtime = createLocalRuntime({
      config,
      repo,
      log: createLogger({ component: 't', sink: (l) => lines.push(l) }),
      now: () => new Date('2026-12-19T10:00:00Z'),
      prediction: testPrediction(async () => forecast),
    });

    const replay = buildReplay({ rows: parseHourlyCsv(readFileSync(root(`data/replays/farrukhabad/${EVENING}.csv`), 'utf8')), deviceId: 'replay-farrukhabad' });
    for (const { payload } of replay) {
      const res = await runtime.app(httpEvent('POST', '/readings', { body: payload, headers: { 'x-api-key': 'k' } }));
      expect(res.statusCode).toBe(202);
    }
    await runtime.idle();

    const stored = lines.map((l) => JSON.parse(l)).filter((e) => e.msg === 'prediction stored');
    expect(stored.length).toBeGreaterThan(20); // one per 30 data-time minutes across the night

    const res = await runtime.app(httpEvent('GET', '/predictions/latest', { query: { fieldId: 'field-1' } }));
    expect(res.statusCode).toBe(200);
    const latest = JSON.parse(res.body) as Prediction;
    expect(PredictionSchema.safeParse(latest).success).toBe(true);
    expect(latest.details?.confirmedRisk).toBeDefined();
    expect(latest.inputs.forecastAvailable).toBe(true);

    // The last prediction made before sunrise should be close to that night's ERA5 minimum.
    const night = parseNightsCsv(readFileSync(root('data/nights/farrukhabad.csv'), 'utf8')).find((n) => n.evening === EVENING)!;
    const beforeSunrise = stored.filter((e) => e.nowTs <= night.sunriseTs).at(-1)!;
    expect(Math.abs(beforeSunrise.predictedMinC - night.tMinC)).toBeLessThan(1.5);

    // After sunrise the replay continues for an hour; predictions then look ahead to the coming night.
    expect(latest.inputs.sunsetTs > night.sunriseTs).toBe(true);

    // Re-running for the same instant with identical inputs stores nothing new.
    const rerun = await runtime.app(httpEvent('POST', '/admin/run-prediction', { headers: { 'x-admin-key': 'adm' }, body: { nowTs: latest.predictedAtTs } }));
    expect(JSON.parse(rerun.body).result.status).toBe('unchanged');
    runtime.stop();
  });

  it('ignores readings from devices that do not feed the field', async () => {
    const lines: string[] = [];
    const config = loadConfig({ DATA_MODE: 'replay', DEVICE_API_KEYS: 'replay-farrukhabad:k,sim-farrukhabad:s' });
    const runtime = createLocalRuntime({ config, repo: createMemoryRepo(), log: createLogger({ component: 't', sink: (l) => lines.push(l) }), now: () => new Date(), prediction: testPrediction() });
    const payload = { v: 1, deviceId: 'sim-farrukhabad', ts: '2017-01-11T13:00:00Z', seq: 1, tempC: 9, heightCm: 50, fwVersion: 'sim-1', source: 'simulator' };
    await runtime.app(httpEvent('POST', '/readings', { body: payload, headers: { 'x-api-key': 's' } }));
    await runtime.idle();
    expect(lines.some((l) => l.includes('prediction stored'))).toBe(false);
  });
});
