/**
 * Soak test: consecutive simulated nights through one long-lived stack, posted over the device
 * path, while simulated dashboard tabs poll the same routes the Tonight page polls. It records
 * memory after each night, poll latency, log volume, and checks the notification state machine
 * night by night. Results: docs/SOAK.md.
 *
 *   npm run soak                      # 7 nights at max speed
 *   npm run soak -- --nights 14 --clients 8
 */
import { parseArgs } from 'node:util';
import { createLogger, nightWindow } from '@pala/core';
import { SCENARIO_IDS, type ScenarioId, generateNight } from '@pala/sim';
import { type Alert, api } from '../apps/web/src/lib/api';
import { brokenNightRule } from './lib/notification-rules';
import { type Stack, startStack } from './lib/stack';

const log = createLogger({ component: 'soak', level: 'info' });
const MB = 1024 * 1024;
const POLL_INTERVAL_MS = 50;
/** Heap growth allowed per stored reading (bytes): the in-memory store keeps every reading. */
const HEAP_BYTES_PER_READING_LIMIT = 4_096;
const FIRST_EVENING = '2026-11-20';

class CheckError extends Error {}
function check(condition: boolean, message: string): void {
  if (!condition) throw new CheckError(`check failed: ${message}`);
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  return new Date(d.getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]!;
}

/** Dashboard tabs polling the Tonight page's routes as fast as POLL_INTERVAL_MS allows. */
function startPollers(stack: Stack, clients: number) {
  const latencies: number[] = [];
  let errors = 0;
  let running = true;
  const tab = async () => {
    while (running) {
      const t0 = performance.now();
      try {
        const status = await api.status(stack.dashboardFetch);
        await Promise.all([
          api.latestReadings(status.deviceId, 1000, stack.dashboardFetch),
          api.latestPrediction(stack.dashboardFetch),
          api.alerts(20, stack.dashboardFetch),
          api.deviceHealth(status.deviceId, stack.dashboardFetch),
        ]);
        latencies.push(performance.now() - t0);
      } catch {
        errors += 1;
      }
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
    }
  };
  const tabs = Array.from({ length: clients }, tab);
  return {
    latencies,
    errors: () => errors,
    stop: async () => {
      running = false;
      await Promise.all(tabs);
    },
  };
}

function checkNight(evening: string, scenario: ScenarioId, messages: readonly Alert[]): void {
  const broken = brokenNightRule(messages);
  check(broken === undefined, `${evening} (${scenario}): ${broken}`);
}

function heapAfterGc(): number {
  (globalThis as { gc?: () => void }).gc?.();
  return process.memoryUsage().heapUsed;
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { nights: { type: 'string', default: '7' }, clients: { type: 'string', default: '4' } } });
  const nights = Number(values.nights);
  const clients = Number(values.clients);
  if (!Number.isInteger(nights) || nights < 1 || nights > 60) throw new Error('--nights must be an integer from 1 to 60');
  if (!Number.isInteger(clients) || clients < 0 || clients > 32) throw new Error('--clients must be an integer from 0 to 32');
  if (!(globalThis as { gc?: unknown }).gc) log.warn('run with node --expose-gc for exact heap figures (npm run soak does this)');

  const stack = await startStack({ dataMode: 'simulated' });
  const pollers = startPollers(stack, clients);
  const t0 = Date.now();
  const heapStart = heapAfterGc();
  const perNight: { evening: string; scenario: ScenarioId; readings: number; messages: string; heapMb: number; rssMb: number; seconds: number }[] = [];
  let totalReadings = 0;
  let warnedNights = 0;
  try {
    for (let n = 0; n < nights; n++) {
      const nightStart = Date.now();
      const evening = addDays(FIRST_EVENING, n);
      const scenario = SCENARIO_IDS[n % SCENARIO_IDS.length]!;
      const window = nightWindow(evening, stack.site.lat, stack.site.lon);
      const emissions = generateNight({ scenario, startTs: window.sunsetTs, durationMin: Math.ceil(window.lengthHours * 60) + 30, seed: 4 + n, deviceId: stack.config.deviceId });
      await stack.postReadings(emissions);
      totalReadings += emissions.length;

      const alerts = (await api.alerts(200, stack.dashboardFetch)).filter((a) => a.evening === evening).reverse();
      checkNight(evening, scenario, alerts);
      if (alerts.some((a) => a.severity === 'WATCH' || a.severity === 'DANGER')) warnedNights += 1;
      const mem = process.memoryUsage();
      perNight.push({
        evening,
        scenario,
        readings: emissions.length,
        messages: alerts.map((a) => `${a.kind} ${a.severity}`).join(', ') || 'none',
        heapMb: +(heapAfterGc() / MB).toFixed(1),
        rssMb: +(mem.rss / MB).toFixed(1),
        seconds: +((Date.now() - nightStart) / 1000).toFixed(1),
      });
      log.info('night done', perNight.at(-1)!);
    }
  } finally {
    await pollers.stop();
    await stack.close();
  }

  const heapGrowth = heapAfterGc() - heapStart;
  const sorted = [...pollers.latencies].sort((a, b) => a - b);
  const errorLogs = stack.logs.filter((l) => l.level === 'error');
  const summary = {
    nights,
    warnedNights,
    clients,
    readings: totalReadings,
    seconds: +((Date.now() - t0) / 1000).toFixed(1),
    heapGrowthMb: +(heapGrowth / MB).toFixed(1),
    heapBytesPerReading: Math.round(heapGrowth / totalReadings),
    dashboardPolls: sorted.length,
    pollErrors: pollers.errors(),
    pollMs: { p50: +percentile(sorted, 50).toFixed(1), p95: +percentile(sorted, 95).toFixed(1), max: +percentile(sorted, 100).toFixed(1) },
    logLines: { warn: stack.logs.length - errorLogs.length, error: errorLogs.length, messages: [...new Set(stack.logs.map((l) => `${l.level}: ${l.msg}`))] },
    deadLetters: stack.deadLetters.length,
  };
  log.info('soak summary', summary);

  check(warnedNights > 0, 'at least one night was warned, so the alert rules were exercised');
  check(summary.pollErrors === 0, `dashboard polls never failed (${summary.pollErrors} errors)`);
  check(errorLogs.length === 0, `no error logs (${errorLogs.map((l) => l.msg).join('; ')})`);
  check(summary.deadLetters === 0, 'no dead letters');
  check(summary.heapBytesPerReading < HEAP_BYTES_PER_READING_LIMIT, `heap growth ${summary.heapBytesPerReading} B per stored reading stays under ${HEAP_BYTES_PER_READING_LIMIT} B`);
  log.info('soak passed', { nights, readings: totalReadings });
}

main().catch((err: unknown) => {
  log.error('soak failed', { err: err instanceof Error ? err.message : String(err) });
  process.exitCode = 1;
});
