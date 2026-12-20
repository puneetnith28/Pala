/**
 * Demo data controls for a running API (npm run dev), through its admin demo routes. The API
 * must run in simulated or replay mode with the in-memory store (the default), so a reset can
 * never touch a real table.
 *
 *   npm run demo:reset                                   # empty the store, then show the Telegram demo budget
 *   npm run demo:budget                                  # how alerts reach Telegram now, and real sends left this hour
 *   npm run demo:seed                                    # reset, then play the golden frost night
 *   npm run demo:seed -- --source 2017-01-11             # a replay night (DATA_MODE=replay)
 *   npm run demo:seed -- --runs 5                        # five takes, compared for identical key moments
 *   npm run demo:seed -- --until danger                  # stop the night once DANGER is announced (for capture)
 *
 * Reads PALA_API_URL (default http://localhost:3000) and ADMIN_API_KEY from the environment or .env.
 */
import { parseArgs } from 'node:util';
import { describeTelegramDelivery } from '@pala/delivery';

const GOLDEN_SOURCE = 'calm-clear-frost';
const POLL_MS = 250;
const SPEEDS = new Set(['60', '600', 'max']);
const UNTIL = ['watch', 'danger'] as const;
type Until = (typeof UNTIL)[number];

interface DemoState {
  status: string;
  sent: number;
  total: number;
  dataFromTs?: string;
  error?: string;
}

interface StoredAlert {
  ts: string;
  kind?: string;
  severity: string;
  predictedMinC?: number | null;
  delivery: string;
}

/** A take's key moments, timed from the first reading so takes on different dates compare. */
interface KeyMoment {
  afterStart: string;
  istClock: string;
  message: string;
  predictedMinC: number | null;
  delivery: string;
}

class DemoError extends Error {}

function config() {
  const base = (process.env.PALA_API_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
  if (!/^https?:\/\//.test(base)) throw new DemoError('PALA_API_URL must start with http:// or https://');
  const adminKey = process.env.ADMIN_API_KEY;
  if (!adminKey) throw new DemoError('ADMIN_API_KEY is not set: use the same value the API was started with');
  return { base, adminKey };
}

async function call(path: string, init: RequestInit = {}): Promise<{ status: number; body: unknown }> {
  const { base, adminKey } = config();
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-admin-key': adminKey, ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new DemoError(`cannot reach the API at ${base}: is npm run dev running?`);
  }
  const body: unknown = await res.json().catch(() => undefined);
  if (res.status === 401) throw new DemoError('the API refused ADMIN_API_KEY: use the value it was started with');
  return { status: res.status, body };
}

const errorOf = (body: unknown) => (body && typeof body === 'object' && 'error' in body ? String((body as { error: unknown }).error) : 'unexpected response');

async function reset(): Promise<void> {
  const { status, body } = await call('/admin/demo/reset', { method: 'POST' });
  if (status !== 200) throw new DemoError(`reset failed (${status}): ${errorOf(body)}`);
}

/**
 * Plays a night to the end. With `until`, the API stops the take itself right after the first
 * message at that level, so the warning stays on screen even at max speed.
 */
async function play(source: string, speed: string, until?: Until): Promise<DemoState> {
  const request = { source, speed: speed === 'max' ? 'max' : Number(speed), ...(until ? { until: until.toUpperCase() } : {}) };
  const { status, body } = await call('/admin/demo/start', { method: 'POST', body: JSON.stringify(request) });
  if (status !== 202) throw new DemoError(`start failed (${status}): ${errorOf(body)}`);
  for (;;) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    const info = await call('/demo');
    const state = (info.body as { state: DemoState }).state;
    if (state.status === 'running') continue;
    if (state.status === 'finished' && until) throw new DemoError(`the night ended without a ${until.toUpperCase()} message`);
    if (state.status === 'finished' || (state.status === 'stopped' && until)) return state;
    throw new DemoError(`demo ${state.status}${state.error ? `: ${state.error}` : ''}`);
  }
}

const istClock = (ts: string) => new Date(Date.parse(ts) + 330 * 60_000).toISOString().slice(11, 16);

function hoursMinutes(ms: number): string {
  const total = Math.round(ms / 60_000);
  return `${Math.floor(total / 60)}h${String(total % 60).padStart(2, '0')}`;
}

async function keyMoments(state: DemoState): Promise<KeyMoment[]> {
  const { body } = await call('/alerts?limit=50');
  const alerts = [...((body as { items: StoredAlert[] }).items ?? [])].reverse();
  const start = Date.parse(state.dataFromTs ?? '');
  return alerts.map((a) => ({
    afterStart: hoursMinutes(Date.parse(a.ts) - start),
    istClock: istClock(a.ts),
    message: `${a.kind ?? 'alert'} ${a.severity}`,
    predictedMinC: a.predictedMinC ?? null,
    delivery: a.delivery,
  }));
}

/** What must match across takes: everything except the calendar date. */
const signature = (moments: readonly KeyMoment[], readings: number) => JSON.stringify({ readings, moments: moments.map(({ afterStart, message, predictedMinC }) => ({ afterStart, message, predictedMinC })) });

async function seed(source: string, speed: string, runs: number, until?: Until): Promise<void> {
  const signatures: string[] = [];
  for (let run = 1; run <= runs; run++) {
    await reset();
    const state = await play(source, speed, until);
    const moments = await keyMoments(state);
    signatures.push(signature(moments, state.total));
    if (run === 1) {
      console.log(`Played ${source} at ${speed}: ${state.sent} of ${state.total} readings from ${istClock(state.dataFromTs!)} IST${until ? `, stopped once ${until.toUpperCase()} was announced` : ''}.`);
      console.log('Key moments:');
      for (const m of moments) console.log(`  +${m.afterStart}  ${m.istClock} IST  ${m.message.padEnd(18)} min ${m.predictedMinC ?? '-'} °C  (${m.delivery})`);
    }
  }
  if (runs > 1) {
    const identical = signatures.every((s) => s === signatures[0]);
    console.log(identical ? `${runs} takes: identical key moments.` : `${runs} takes: key moments DIFFER.`);
    if (!identical) process.exitCode = 1;
  }
}

/** The API's Telegram delivery mode and demo budget, from the public GET /demo. */
async function budgetLine(): Promise<string> {
  const { status, body } = await call('/demo');
  const telegram = (body as { telegram?: Parameters<typeof describeTelegramDelivery>[0] } | undefined)?.telegram;
  if (status !== 200 || !telegram) throw new DemoError(`could not read the demo budget (${status}): ${errorOf(body)}`);
  return describeTelegramDelivery(telegram);
}

async function main(): Promise<void> {
  const command = process.argv[2];
  const { values } = parseArgs({
    args: process.argv.slice(3),
    options: { source: { type: 'string', default: GOLDEN_SOURCE }, speed: { type: 'string', default: 'max' }, runs: { type: 'string', default: '1' }, until: { type: 'string' } },
  });
  if (command === 'reset') {
    await reset();
    console.log('Demo store reset: no readings, predictions, alerts or notification state. The next take sends its first alert again.');
    console.log(await budgetLine());
    return;
  }
  if (command === 'budget') {
    console.log(await budgetLine());
    return;
  }
  if (command === 'seed') {
    if (!/^[a-z0-9-]{1,64}$/.test(values.source!)) throw new DemoError('--source must be a scenario id or a replay date');
    if (!SPEEDS.has(values.speed!)) throw new DemoError('--speed must be 60, 600 or max');
    const runs = Number(values.runs);
    if (!Number.isInteger(runs) || runs < 1 || runs > 10) throw new DemoError('--runs must be an integer from 1 to 10');
    const until = values.until;
    if (until !== undefined && !(UNTIL as readonly string[]).includes(until)) throw new DemoError('--until must be watch or danger');
    if (until !== undefined && runs > 1) throw new DemoError('--until stops a take part-way, so it cannot be combined with --runs');
    await seed(values.source!, values.speed!, runs, until as Until | undefined);
    return;
  }
  throw new DemoError('usage: demo.ts reset | budget | seed [--source id] [--speed 60|600|max] [--runs n] [--until watch|danger]');
}

main().catch((err: unknown) => {
  console.error(err instanceof DemoError ? err.message : err);
  process.exitCode = 1;
});
