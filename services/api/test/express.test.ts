import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateNight, httpSink, runEmissions } from '@pala/sim';
import { createApp } from '../src/app';
import { createExpressApp } from '../src/http/express-adapter';
import { createMemoryRepo } from '../src/repo/memory-repo';
import { silentLog } from './helpers';

describe('Express adapter (primary dev server)', () => {
  let server: Server;
  let base: string;

  beforeAll(async () => {
    const app = createApp({
      repo: createMemoryRepo(),
      deviceKeys: new Map([['sim-key', 'sim-farrukhabad']]),
      defaultFieldId: 'field-1',
      now: () => new Date('2026-12-19T10:00:00Z'),
      log: silentLog,
    });
    server = createExpressApp(app).listen(0);
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it('accepts a simulated night posted by the simulator and serves it back', async () => {
    const emissions = generateNight({
      scenario: 'calm-clear-frost',
      startTs: '2026-12-18T12:00:00.000Z',
      durationMin: 120,
      seed: 3,
      deviceId: 'sim-farrukhabad',
    });
    const summary = await runEmissions(emissions, { speed: Infinity, sink: httpSink(`${base}/readings`, 'sim-key') });
    expect(summary.byStatus).toEqual({ '202': 121 });

    const res = await fetch(`${base}/readings?deviceId=sim-farrukhabad&from=2026-12-18T12:00:00Z&to=2026-12-18T14:00:00Z&limit=2000`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { count: number };
    expect(body.count).toBe(121);
  });

  it('passes raw bodies through so the handler decides on malformed JSON and size', async () => {
    const bad = await fetch(`${base}/readings`, { method: 'POST', headers: { 'x-api-key': 'sim-key', 'content-type': 'application/json' }, body: '{oops' });
    expect(bad.status).toBe(400);
    const big = await fetch(`${base}/readings`, { method: 'POST', headers: { 'x-api-key': 'sim-key' }, body: 'x'.repeat(20_000) });
    expect(big.status).toBe(413);
  });

  it('keeps router behaviour identical to direct handler calls', async () => {
    expect((await fetch(`${base}/nope`)).status).toBe(404);
    expect((await fetch(`${base}/alerts`, { method: 'POST' })).status).toBe(405);
    const health = await fetch(`${base}/health`);
    expect(health.headers.get('x-powered-by')).toBeNull();
    expect(await health.json()).toEqual({ status: 'ok' });
  });
});
