/**
 * End-to-end ingest smoke test: simulator -> HTTP -> Express -> handlers -> repository -> queries.
 * Uses the in-memory repository on a random port, so it never depends on Docker or the network.
 *   npm run e2e:ingest
 */
import type { AddressInfo } from 'node:net';
import { createLogger, loadConfig } from '@pala/core';
import { generateNight, httpSink, runEmissions } from '@pala/sim';
import { createExpressApp } from '../services/api/src/http/express-adapter';
import { createMemoryRepo } from '../services/api/src/repo/memory-repo';
import { loadPredictionSetup } from '../services/api/src/prediction-setup';
import { createLocalRuntime } from '../services/api/src/runtime';

const START = '2026-12-18T12:00:00.000Z';
const NIGHT_MIN = 810;
const KEY = 'e2e-key';
const log = createLogger({ component: 'e2e-ingest', level: 'info' });

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(`check failed: ${message}`);
  log.info('ok', { check: message });
}

async function main(): Promise<void> {
  const config = loadConfig({ DATA_MODE: 'simulated', DEVICE_API_KEYS: `sim-farrukhabad:${KEY}`, LOG_LEVEL: 'warn' });
  const runtime = createLocalRuntime({ config, repo: createMemoryRepo(), log: createLogger({ component: 'api', level: 'warn' }), now: () => new Date(), prediction: { ...loadPredictionSetup(config), getForecast: async () => undefined } });
  const server = createExpressApp(runtime.app).listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    const night = generateNight({ scenario: 'wifi-dropout', startTs: START, durationMin: NIGHT_MIN, seed: 11, deviceId: 'sim-farrukhabad' });
    const started = Date.now();
    const first = await runEmissions(night, { speed: Infinity, sink: httpSink(`${base}/readings`, KEY) });
    check(first.byStatus['202'] === NIGHT_MIN + 1, `all ${NIGHT_MIN + 1} readings accepted with 202`);

    const retry = await runEmissions(night.slice(0, 50), { speed: Infinity, sink: httpSink(`${base}/readings`, KEY) });
    check(retry.byStatus['200'] === 50, 're-sent readings answered 200 duplicate');

    const res = await fetch(`${base}/readings?deviceId=sim-farrukhabad&from=${START}&to=2026-12-19T12:00:00Z&limit=2000`);
    const body = (await res.json()) as { count: number; items: { seq: number; quality: string[]; source: string }[] };
    check(body.count === NIGHT_MIN + 1, 'stored exactly once per reading');
    check(body.items.every((r, i) => r.seq === i), 'returned in data-time order');
    check(body.items.every((r) => r.source === 'simulator'), 'provenance carried on every item');
    check(body.items.filter((r) => r.quality.includes('lateArrival')).length === 80, 'late backlog flagged');

    const wrongKey = await httpSink(`${base}/readings`, 'wrong')(night[0]!.payload);
    check(wrongKey === 401, 'wrong key rejected with 401');
    const bad = await fetch(`${base}/readings`, { method: 'POST', headers: { 'x-api-key': KEY }, body: '{"v":1}' });
    check(bad.status === 400, 'invalid payload rejected with 400');
    const health = (await (await fetch(`${base}/devices/sim-farrukhabad/health`)).json()) as { status: string };
    check(health.status === 'ok', 'device health reports ok');

    await runtime.idle();
    log.info('e2e ingest passed', { readings: body.count, ms: Date.now() - started });
  } finally {
    runtime.stop();
    server.close();
  }
}

main().catch((err: unknown) => {
  log.error('e2e ingest failed', { err });
  process.exitCode = 1;
});
