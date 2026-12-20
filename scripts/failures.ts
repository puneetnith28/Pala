/**
 * Failure-injection matrix (docs/FAILURES.md). Each case breaks one dependency of the full
 * stack, plays a simulated frost night through it, and checks that Pala degrades clearly instead
 * of crashing, going silent or inventing data, and that the dashboard can show what happened.
 * The prediction engine's own data drills are in docs/evidence/drills.md.
 *
 *   npm run failures
 */
import { ScriptedModel } from '@pala/agent';
import { createLogger, nightWindow } from '@pala/core';
import type { Sender, SpeechSynthesizer } from '@pala/delivery';
import { generateNight } from '@pala/sim';
import { ApiError, api } from '../apps/web/src/lib/api';
import { buildHero } from '../apps/web/src/lib/hero';
import { pageState } from '../apps/web/src/lib/page-state';
import type { Repo } from '../services/api/src/repo/repo';
import { MAX_DELIVERY_ATTEMPTS } from '../services/api/src/services/alerting';
import { currentEvening } from '../services/api/src/services/demo';
import { DEVICE_KEY, type Stack, type StackOptions, startStack } from './lib/stack';

const log = createLogger({ component: 'failures', level: 'info' });
/** Delivery retries without real back-off waits, so the matrix runs in seconds. */
const NO_WAIT = { sleep: async () => undefined };
const MINUTE_MS = 60_000;

class CheckError extends Error {}
function check(condition: boolean, message: string): void {
  if (!condition) throw new CheckError(message);
}

/** A model that never answers within the drafter's time budget (a stalled LLM call). */
class HangingModel extends ScriptedModel {
  constructor() {
    super([]);
  }
  override async *stream(): ReturnType<ScriptedModel['stream']> {
    await new Promise((resolve) => setTimeout(resolve, 2_000).unref());
    yield* [];
    throw new Error('model gave up');
  }
}

function night(stack: Stack, scenario: 'calm-clear-frost' | 'sensor-glitch' = 'calm-clear-frost') {
  const window = nightWindow(currentEvening(new Date()), stack.site.lat, stack.site.lon);
  return generateNight({ scenario, startTs: window.sunsetTs, durationMin: Math.ceil(window.lengthHours * 60) + 30, seed: 4, deviceId: stack.config.deviceId });
}

async function withStack<T>(opts: StackOptions, fn: (stack: Stack) => Promise<T>): Promise<T> {
  const stack = await startStack(opts);
  try {
    return await fn(stack);
  } finally {
    await stack.close();
  }
}

const loggedMessages = (stack: Stack) => [...new Set(stack.logs.map((l) => `${l.level}: ${l.msg}`))];

/** Wraps every repository method so it rejects while `isDown()` is true. */
function switchableRepo(isDown: () => boolean) {
  return (repo: Repo): Repo =>
    new Proxy(repo, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver) as unknown;
        if (typeof value !== 'function') return value;
        return (...args: unknown[]) => (isDown() ? Promise.reject(new Error('storage unavailable (injected)')) : (value as (...a: unknown[]) => unknown).apply(target, args));
      },
    });
}

type Case = { id: string; run: () => Promise<string> };

const cases: Case[] = [
  {
    id: 'storage-down',
    run: async () => {
      let down = false;
      return withStack({ dataMode: 'simulated', wrapRepo: switchableRepo(() => down) }, async (stack) => {
        const n = night(stack);
        await stack.postReadings(n.slice(0, 300));
        const before = await api.latestPrediction(stack.dashboardFetch);
        down = true;
        const during = await stack.postReadings(n.slice(300, 310));
        check(during['500'] === 10, `readings answered 500 while storage is down (got ${JSON.stringify(during)})`);
        const read = await api.latestPrediction(stack.dashboardFetch).then(
          () => 'ok',
          (e: unknown) => (e instanceof ApiError ? e.status : 'other'),
        );
        check(read === 500, `dashboard reads fail with 500 (got ${read})`);
        const page = pageState({ statusLoaded: true, errors: [new ApiError(500, 'internal error')], readings: undefined, prediction: undefined, health: undefined, nowMs: Date.now() });
        check(page.banners.some((b) => b.kind === 'bad-response'), 'dashboard shows the bad-response banner');
        check((await fetch(`${stack.base}/status`)).status === 200, 'the API process stays up (GET /status still answers)');
        down = false;
        // The probe keeps unsent readings and re-sends them; the store takes each exactly once.
        const resent = await stack.postReadings(n.slice(300));
        check(resent['202'] === n.length - 300, 'every re-sent reading accepted after recovery');
        const after = await api.latestPrediction(stack.dashboardFetch);
        check(after !== null && before !== null && after.predictedAtTs > before.predictedAtTs, `new predictions after recovery (${before?.predictedAtTs} -> ${after?.predictedAtTs})`);
        return `POST /readings answers 500 (logged, process stays up); dashboard shows the bad-response banner; after recovery the re-sent ${n.length - 300} readings all land and predictions resume`;
      });
    },
  },
  {
    id: 'forecast-offline',
    run: () =>
      withStack(
        {
          dataMode: 'simulated',
          getForecast: async () => {
            throw new Error('fetch failed (injected)');
          },
        },
        async (stack) => {
          await stack.postReadings(night(stack));
          const alerts = await api.alerts(50, stack.dashboardFetch);
          check(alerts.some((a) => a.severity === 'DANGER'), 'frost still detected from the sensor curve alone');
          const from = new Date(Date.now() - 3 * 3_600_000).toISOString();
          const res = await fetch(`${stack.base}/forecast?from=${encodeURIComponent(from)}&to=${encodeURIComponent(new Date().toISOString())}`);
          const forecast = (await res.json()) as { available: boolean };
          check(res.status === 200 && forecast.available === false, 'GET /forecast says unavailable instead of failing');
          return `prediction runs continue on the sensor curve and still raise DANGER; /forecast answers available:false; logged: ${loggedMessages(stack).join('; ') || 'nothing at warn level'}`;
        },
      ),
  },
  {
    id: 'llm-timeout',
    run: () =>
      withStack({ dataMode: 'simulated', model: () => new HangingModel(), drafterTimeoutMs: 200 }, async (stack) => {
        await stack.postReadings(night(stack).slice(0, 420));
        const alerts = await api.alerts(50, stack.dashboardFetch);
        check(alerts.some((a) => a.severity === 'WATCH' || a.severity === 'DANGER'), 'the warning is still sent');
        const trace = await api.latestTrace(stack.dashboardFetch);
        check(trace !== null && trace.source === 'template', 'the trace shows the template fallback');
        check(trace!.fallbackReasons.some((r) => /time/i.test(r)), `fallback reason names the timeout (${trace!.fallbackReasons.join('; ')})`);
        return `the warning is drafted by the cited template; the Why page trace shows source "template" and reasons: ${[...new Set(trace!.fallbackReasons)].join('; ')}`;
      }),
  },
  {
    id: 'speech-error',
    run: () => {
      const synth = {
        synthesize: async () => {
          throw new Error('Polly ThrottlingException (injected)');
        },
      } as unknown as SpeechSynthesizer;
      // A working live sender, so the overall status reflects the failed voice channel.
      const texts: string[] = [];
      const sender: Sender = { mode: 'live', sendText: async (t: string) => void texts.push(t), sendVoice: async () => ({ method: 'voice-mp3' as const }) };
      return withStack({ dataMode: 'simulated', synth, sender, retry: NO_WAIT }, async (stack) => {
        await stack.postReadings(night(stack).slice(0, 420));
        const alerts = await api.alerts(50, stack.dashboardFetch);
        check(alerts.length > 0, 'warnings are still sent');
        const first = alerts.at(-1)!;
        check(first.channels?.text === 'sent' && first.channels.voice === 'failed' && first.delivery === 'partial', `text still goes out, voice marked failed (got ${JSON.stringify(first.channels)})`);
        check(first.audioRef === undefined, 'no audio link is offered for a failed voice note');
        check(stack.deadLetters.some((d) => d.channel === 'voice'), 'failed voice note recorded as a dead letter');
        return `text still sent (${texts.length} messages), voice channel "failed", alert status "${first.delivery}", re-tried on later runs; ${stack.deadLetters.length} dead letters; the dashboard chip shows the failed voice note`;
      });
    },
  },
  {
    id: 'telegram-error',
    run: () => {
      const sender = {
        mode: 'live',
        sendText: async () => {
          throw new Error('Telegram sendMessage HTTP 502 (injected)');
        },
        sendVoice: async () => {
          throw new Error('Telegram sendVoice HTTP 502 (injected)');
        },
      } as unknown as Sender;
      return withStack({ dataMode: 'simulated', sender, retry: NO_WAIT }, async (stack) => {
        await stack.postReadings(night(stack));
        const alerts = await api.alerts(50, stack.dashboardFetch);
        check(alerts.length > 0 && alerts.every((a) => a.delivery === 'failed'), 'every alert recorded as failed, not lost');
        check(alerts.every((a) => (a.attempts ?? 1) <= MAX_DELIVERY_ATTEMPTS), `retries stop at ${MAX_DELIVERY_ATTEMPTS} attempts per alert`);
        const resent = alerts.filter((a) => (a.attempts ?? 1) > 1);
        check(resent.length > 0, 'failed alerts are re-sent on later runs');
        check(alerts.every((a) => (a.lastError ?? '').length > 0), 'each failed alert keeps its error text');
        const p = await api.latestPrediction(stack.dashboardFetch);
        check(p !== null, 'prediction runs carry on regardless');
        const hero = buildHero({ prediction: p, alerts, advisories: await api.advisories(stack.dashboardFetch) });
        check(hero.alert === undefined || hero.alert.delivery === 'failed', 'the dashboard shows the failed delivery, not a sent one');
        const maxAttempts = Math.max(...alerts.map((a) => a.attempts ?? 1));
        return `${alerts.length} alerts stored as "failed" with their error text; re-sent on later runs (newest message of the night only, ${resent.length} of them, up to ${maxAttempts} attempts); ${stack.deadLetters.length} dead letters; predictions unaffected`;
      });
    },
  },
  {
    id: 'sensor-stops',
    run: async () => {
      let clock = Date.now();
      return withStack({ dataMode: 'simulated', now: () => new Date(clock) }, async (stack) => {
        await stack.postReadings(night(stack).slice(0, 300));
        const fresh = await api.deviceHealth(stack.config.deviceId, stack.dashboardFetch);
        check(fresh.status === 'ok', `device ok while reporting (got ${fresh.status})`);
        clock += 20 * MINUTE_MS; // the probe goes quiet for 20 minutes of wall time
        const stale = await api.deviceHealth(stack.config.deviceId, stack.dashboardFetch);
        check(stale.status === 'stale', `device reported stale after silence (got ${stale.status})`);
        const readings = await api.latestReadings(stack.config.deviceId, 1000, stack.dashboardFetch);
        const page = pageState({ statusLoaded: true, errors: [], readings, prediction: await api.latestPrediction(stack.dashboardFetch), health: stale, nowMs: clock });
        check(page.banners.some((b) => b.kind === 'stale'), 'dashboard shows the stale banner');
        check(page.mode === 'ready', 'the last known data stays on screen');
        return 'device health turns "stale" after 20 min of silence; the dashboard keeps the last data under a stale banner; no new runs (data time stops)';
      });
    },
  },
  {
    id: 'duplicate-readings',
    run: () =>
      withStack({ dataMode: 'simulated' }, async (stack) => {
        const n = night(stack).slice(0, 400);
        await stack.postReadings(n);
        const alertsBefore = (await api.alerts(50, stack.dashboardFetch)).length;
        const again = await stack.postReadings(n);
        check(again['200'] === n.length, `every duplicate answered 200 (got ${JSON.stringify(again)})`);
        const readings = await api.latestReadings(stack.config.deviceId, 1000, stack.dashboardFetch);
        check(readings.length === n.length, 'each reading stored once');
        check((await api.alerts(50, stack.dashboardFetch)).length === alertsBefore, 'duplicates trigger no extra alerts');
        return `${n.length} duplicates answered 200; each reading stored once; no extra prediction runs or alerts`;
      }),
  },
  {
    id: 'sensor-glitch',
    run: async () => {
      // The glitch scenario is the same frost night with -127 / 85.0 faults and a +6 C spike.
      const sequence = async (scenario: 'calm-clear-frost' | 'sensor-glitch') =>
        withStack({ dataMode: 'simulated' }, async (stack) => {
          const statuses = await stack.postReadings(night(stack, scenario));
          const readings = await api.latestReadings(stack.config.deviceId, 1000, stack.dashboardFetch);
          const alerts = (await api.alerts(50, stack.dashboardFetch)).reverse();
          return { statuses, readings, signature: alerts.map((a) => `${a.kind} ${a.severity} ${a.ts}`) };
        });
      const clean = await sequence('calm-clear-frost');
      const faulty = await sequence('sensor-glitch');
      const flagged = faulty.readings.filter((r) => r.quality.length > 0);
      check(flagged.length > 0, 'the plausible-looking spike is stored but flagged');
      const rejected = Object.entries(faulty.statuses).filter(([code]) => code !== '202').reduce((n, [, c]) => n + c, 0);
      check(rejected === 3, `the three -127 / 85.0 sentinel readings are rejected at ingest (statuses ${JSON.stringify(faulty.statuses)})`);
      check(faulty.signature.join('|') === clean.signature.join('|'), `faults change no alert, its level or its timing (clean: ${clean.signature.join(', ')}; faulty: ${faulty.signature.join(', ')})`);
      return `3 sentinel readings (-127, 85.0) rejected at ingest with ${Object.keys(faulty.statuses).filter((c) => c !== '202').join('/')}; ${flagged.length} spike readings stored, flagged and excluded; alerts identical to the clean night (${faulty.signature.length} messages, same times)`;
    },
  },
  {
    id: 'wrong-keys',
    run: () =>
      withStack({ dataMode: 'simulated' }, async (stack) => {
        const payload = night(stack)[0]!.payload;
        const res = await fetch(`${stack.base}/readings`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': `${DEVICE_KEY}-wrong` }, body: JSON.stringify(payload) });
        check(res.status === 401, `wrong device key rejected (got ${res.status})`);
        check(!(await res.text()).includes(DEVICE_KEY), 'the error does not echo the key');
        const admin = await fetch(`${stack.base}/admin/demo/reset`, { method: 'POST', headers: { 'x-admin-key': 'nope' } });
        check(admin.status === 401, 'admin routes reject a wrong key');
        check((await api.latestReadings(stack.config.deviceId, 10, stack.dashboardFetch)).length === 0, 'nothing stored');
        return 'POST /readings and admin routes answer 401 without echoing keys; nothing stored';
      }),
  },
];

async function main(): Promise<void> {
  let failed = 0;
  for (const c of cases) {
    const t0 = Date.now();
    try {
      const observed = await c.run();
      log.info('case passed', { case: c.id, seconds: +((Date.now() - t0) / 1000).toFixed(1), observed });
    } catch (err) {
      failed += 1;
      log.error('case failed', { case: c.id, err: err instanceof Error ? err.message : String(err) });
    }
  }
  log.info('failure matrix finished', { cases: cases.length, failed });
  if (failed > 0) process.exitCode = 1;
}

main().catch((err: unknown) => {
  log.error('failure matrix crashed', { err: err instanceof Error ? err.message : String(err) });
  process.exitCode = 1;
});
