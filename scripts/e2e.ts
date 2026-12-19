/**
 * Full-chain end-to-end run. Each scenario drives the whole system over HTTP, exactly as a
 * device and the dashboard would:
 *
 *   demo controller (simulator or ERA5 replay) -> POST /readings -> store -> data-time scheduler
 *   -> prediction -> risk tracker -> cited drafter -> speech -> delivery (dry-run) -> audio cache
 *   -> agent trace -> GET routes read by the dashboard's own typed client and view models.
 *
 * Offline by design: no forecast (or a recorded fixture for the replay), the cited template
 * drafter, placeholder audio and dry-run delivery. Nothing here needs keys or the network.
 *
 *   npm run e2e                       # ingest smoke test, then this, once, at max speed
 *   npm run e2e:full -- --runs 3      # three passes in a row
 *   npm run e2e:full -- --speed 60    # real 60x pacing (about 13 minutes per night)
 */
import { parseArgs } from 'node:util';
import { createLogger, loadConfig, nightWindow } from '@pala/core';
import { generateNight } from '@pala/sim';
import { api } from '../apps/web/src/lib/api';
import { buildChartModel } from '../apps/web/src/lib/chart-model';
import { alertsForNight, buildHero } from '../apps/web/src/lib/hero';
import { pageState } from '../apps/web/src/lib/page-state';
import { currentEvening } from '../services/api/src/services/demo';
import { loadPredictionSetup } from '../services/api/src/prediction-setup';
import { brokenNightRule } from './lib/notification-rules';
import { type Stack, startStack } from './lib/stack';

const log = createLogger({ component: 'e2e', level: 'info' });
const HOUR_MS = 3_600_000;
/** A DANGER warning must arrive at least this long before the coldest reading of the night. */
const MIN_DANGER_LEAD_H = 1;
const MP3_MAGIC = [Buffer.from('ID3'), Buffer.from([0xff, 0xfb]), Buffer.from([0xff, 0xf3]), Buffer.from([0xff, 0xf2])];

type Speed = 60 | 600 | 'max';

interface ScenarioResult {
  scenario: string;
  ms: number;
  readings: number;
  alerts: string;
  notes: string[];
}

class CheckError extends Error {}

/** 24-hour IST clock time, for the run log. */
const istTime = (ts: string) => new Date(Date.parse(ts) + 330 * 60_000).toISOString().slice(11, 16);

function check(condition: boolean, message: string): void {
  if (!condition) throw new CheckError(`check failed: ${message}`);
}

function timeoutFor(speed: Speed, nightReadings = 900): number {
  // At 60x a minute of data takes a second; leave a generous margin for prediction runs.
  return speed === 'max' ? 120_000 : (nightReadings * 60_000) / speed + 60_000;
}

/** Starts a demo source and waits for it to finish, through the same routes the dashboard uses. */
async function play(stack: Stack, source: string, speed: Speed): Promise<number> {
  const started = await stack.admin('/admin/demo/start', { source, speed });
  check(started.status === 202, `demo start for ${source} answered 202 (got ${started.status})`);
  const state = await stack.waitForDemo(timeoutFor(speed));
  check(state.status === 'finished', `demo ${source} finished (got ${state.status}${state.error ? `: ${state.error}` : ''})`);
  check(state.sent === state.total, `demo ${source} sent every reading (${state.sent}/${state.total})`);
  await stack.runtime.idle();
  return state.total;
}

/** Everything the Tonight page loads, fetched and validated by the dashboard's own client. */
async function loadDashboard(stack: Stack) {
  const f = stack.dashboardFetch;
  const status = await api.status(f);
  const [readings, prediction, alerts, advisories, trace, health, demo] = await Promise.all([
    api.latestReadings(status.deviceId, 1000, f),
    api.latestPrediction(f),
    api.alerts(50, f),
    api.advisories(f),
    api.latestTrace(f),
    api.deviceHealth(status.deviceId, f),
    api.demo(f),
  ]);
  const forecast = prediction ? await api.forecast(prediction.inputs.sunsetTs, prediction.inputs.sunriseTs, f) : undefined;
  return { status, readings, prediction, alerts, advisories, trace, health, demo, forecast };
}

async function fetchAudio(stack: Stack, key: string): Promise<Buffer> {
  const res = await fetch(`${stack.base}/audio/${encodeURIComponent(key)}`);
  check(res.status === 200, `audio ${key} served (got ${res.status})`);
  check((res.headers.get('content-type') ?? '').startsWith('audio/mpeg'), 'audio served as audio/mpeg');
  return Buffer.from(await res.arrayBuffer());
}

const severities = (alerts: readonly { kind?: string; severity: string }[]) =>
  [...alerts]
    .reverse()
    .filter((a) => a.kind === 'alert' || a.kind === 'escalation')
    .map((a) => a.severity);

/**
 * Tonight's dates, posted over HTTP with the device key exactly as the probe would. The
 * dashboard is checked twice: at the coldest point of the night, and after sunrise.
 */
async function frostNight(speed: Speed): Promise<ScenarioResult> {
  const t0 = Date.now();
  const stack = await startStack({ dataMode: 'simulated' });
  const notes: string[] = [];
  try {
    const window = nightWindow(currentEvening(new Date()), stack.site.lat, stack.site.lon);
    const emissions = generateNight({
      scenario: 'calm-clear-frost',
      startTs: window.sunsetTs,
      durationMin: Math.ceil(window.lengthHours * 60) + 30,
      seed: 4,
      deviceId: stack.config.deviceId,
    });
    // The coldest reading up to sunrise (the curve keeps sinking until the sun is up).
    const beforeSunrise = emissions.filter((e) => e.payload.ts <= window.sunriseTs);
    const coldestAt = beforeSunrise.reduce((a, b) => (b.payload.tempC < a.payload.tempC ? b : a)).payload.ts;
    const split = emissions.findIndex((e) => e.payload.ts > coldestAt);
    check(split > 0 && split < emissions.length, 'the coldest reading falls inside the night');
    const pace = speed === 'max' ? Number.POSITIVE_INFINITY : speed;

    // Sunset to the coldest reading.
    const first = await stack.postReadings(emissions.slice(0, split), pace);
    check(first['202'] === split, `every reading up to the coldest point accepted with 202 (${JSON.stringify(first)})`);
    const d = await loadDashboard(stack);
    check(d.status.badge === 'SIMULATED' && d.status.deliveryMode === 'dry-run', 'status badges SIMULATED with dry-run delivery');
    check(d.readings.length === Math.min(split, 1000), `dashboard sees the night's readings (${d.readings.length})`);
    check(d.readings.every((r) => r.source === 'simulator'), 'every reading carries simulator provenance');
    check(d.prediction !== null && d.prediction.inputs.sunsetTs === window.sunsetTs, "a stored prediction for tonight's night is served");
    const p = d.prediction!;

    // The warning sequence so far: one WATCH alert, then one escalation to DANGER.
    const night = alertsForNight(d.alerts, p);
    check(severities(night).join('>') === 'WATCH>DANGER', `warnings were WATCH then DANGER (got ${severities(night).join('>') || 'none'})`);
    const danger = night.find((a) => a.severity === 'DANGER' && a.kind === 'escalation');
    check(danger !== undefined, `DANGER arrived as an escalation (alerts: ${night.map((a) => `${a.kind}:${a.severity}`).join(', ')})`);
    check(night.every((a) => a.delivery === 'dry-run'), 'every alert went through dry-run delivery');
    check(night.every((a) => a.advisoryIds.length > 0), 'every warning cites advisories');

    // Sensible timing: after sunset, and well before the coldest reading.
    const leadH = (Date.parse(coldestAt) - Date.parse(danger!.ts)) / HOUR_MS;
    check(Date.parse(danger!.ts) >= Date.parse(window.sunsetTs), 'DANGER raised after sunset');
    check(leadH >= MIN_DANGER_LEAD_H, `DANGER raised ${leadH.toFixed(1)} h before the coldest reading (at least ${MIN_DANGER_LEAD_H} h)`);
    notes.push(`DANGER at ${istTime(danger!.ts)} IST, ${leadH.toFixed(1)} h before the coldest reading at ${istTime(coldestAt)} IST`);

    // The voice note is real MP3 bytes behind the dashboard's audio route.
    check(danger!.audioRef !== undefined, 'DANGER alert has a voice note');
    const mp3 = await fetchAudio(stack, danger!.audioRef!);
    check(MP3_MAGIC.some((m) => mp3.subarray(0, m.length).equals(m)), 'voice note is MP3');
    check(danger!.placeholderAudio === true, 'placeholder audio is labelled as such');

    // The dashboard renders this as DANGER with cited actions and a populated chart.
    const hero = buildHero({ prediction: p, alerts: d.alerts, advisories: d.advisories });
    check(hero.risk === 'DANGER' && hero.actions.length > 0, `hero shows DANGER with actions (got ${hero.risk})`);
    check(hero.actions.every((a) => a.source?.url.startsWith('https://') === true), 'every hero action links its source');
    const chart = buildChartModel({ readings: d.readings, prediction: p, forecast: d.forecast, thresholds: d.status.thresholds });
    check(chart.sensor.length > 0 && chart.predicted.length > 0, 'chart has sensor and predicted series');
    check(d.forecast?.available === false, 'forecast reported as unavailable offline, not invented');
    check(d.trace !== null && d.trace.source === 'template' && d.trace.advisoryIds.length > 0, 'agent trace shows the cited template drafter');
    check(d.health.status === 'ok' || d.health.status === 'stale', `device health is reported (${d.health.status})`);
    const page = pageState({ statusLoaded: true, errors: [], readings: d.readings, prediction: p, health: d.health, nowMs: Date.now() });
    check(page.mode === 'ready', `page state is ready (got ${page.mode})`);
    if (page.banners.length > 0) notes.push(`banners: ${page.banners.map((b) => b.kind).join(', ')}`);

    // The rest of the night, through sunrise: no repeat warnings, then the all-clear.
    const rest = await stack.postReadings(emissions.slice(split), pace);
    check(rest['202'] === emissions.length - split, 'every reading after the coldest point accepted with 202');
    const morning = await loadDashboard(stack);
    const all = alertsForNight(morning.alerts, p);
    check(severities(morning.alerts).join('>') === 'WATCH>DANGER', `no repeated warnings by morning (got ${severities(morning.alerts).join('>')})`);
    const nightMessages = [...morning.alerts].reverse().filter((a) => a.evening === currentEvening(new Date(Date.parse(window.sunsetTs))));
    const broken = brokenNightRule(nightMessages);
    check(broken === undefined, `every message of the night follows the rules (${broken}): ${nightMessages.map((a) => a.kind).join(', ')}`);
    check(!nightMessages.some((a) => a.kind === 'de-escalation'), 'no de-escalation on a night that only got colder');
    check(morning.alerts.some((a) => a.kind === 'all-clear'), 'an all-clear followed sunrise');
    notes.push(`notifications, oldest first: ${[...(all.length ? all : morning.alerts)].reverse().map((a) => `${a.kind} ${a.severity}`).join(', ')}`);
    check(stack.deadLetters.length === 0, 'no dead letters');

    // Reset returns the stack to empty, as before a demo take.
    check((await stack.admin('/admin/demo/reset')).status === 200, 'reset answered 200');
    check((await api.latestPrediction(stack.dashboardFetch)) === null, 'no prediction after reset');
    check((await api.alerts(5, stack.dashboardFetch)).length === 0, 'no alerts after reset');

    return { scenario: 'simulated calm-clear-frost (device HTTP path)', ms: Date.now() - t0, readings: emissions.length, alerts: severities(morning.alerts).join(' > '), notes: [...notes, ...warnings(stack)] };
  } finally {
    await stack.close();
  }
}

async function quietNight(speed: Speed): Promise<ScenarioResult> {
  const t0 = Date.now();
  const stack = await startStack({ dataMode: 'simulated' });
  try {
    const total = await play(stack, 'cloudy-mild', speed);
    const d = await loadDashboard(stack);
    check(severities(d.alerts).length === 0, `no frost warning on a cloudy mild night (got ${severities(d.alerts).join('>')})`);
    const hero = buildHero({ prediction: d.prediction, alerts: d.alerts, advisories: d.advisories });
    // After sunrise the page has moved on to the coming evening, so GREEN or not-yet-known.
    check(hero.risk === 'GREEN' || hero.risk === 'UNKNOWN', `hero shows no warning (got ${hero.risk})`);
    check(hero.actions.length === 0, 'no protective actions offered');
    return { scenario: 'simulated cloudy-mild', ms: Date.now() - t0, readings: total, alerts: 'none', notes: warnings(stack) };
  } finally {
    await stack.close();
  }
}

/** The coldest clear, calm night in the ERA5 record, with its recorded forecast fixture. */
async function replayNight(speed: Speed): Promise<ScenarioResult> {
  const t0 = Date.now();
  const evening = '2017-01-11';
  const fixture = loadPredictionSetup(loadConfig({ FORECAST_SOURCE: 'fixture', FORECAST_FIXTURE: `data/fixtures/forecast-farrukhabad-${evening}.json` }));
  const stack = await startStack({ dataMode: 'replay', getForecast: fixture.getForecast });
  try {
    const total = await play(stack, evening, speed);
    const d = await loadDashboard(stack);
    check(d.status.badge === 'REPLAY', 'status badges REPLAY');
    check(d.readings.every((r) => r.source === 'replay' && r.ts.startsWith('2017-01-1')), 'readings are labelled replay and keep their historic dates');
    // Runs after sunrise belong to the coming evening, so the last one may point at the 12th.
    check(d.prediction !== null && /^2017-01-1[12]T/.test(d.prediction.inputs.sunsetTs), `prediction stays on the replayed dates (got ${d.prediction?.inputs.sunsetTs})`);
    check(d.forecast?.available === true && d.forecast.hours.length > 0, 'recorded forecast fixture is served for the replayed night');
    // ERA5 bottoms out at 3.4 °C here: above the 2 °C danger line, so DANGER would be a false alarm.
    check(!severities(d.alerts).includes('DANGER'), `no DANGER on a night that stayed above 3 °C (got ${severities(d.alerts).join('>') || 'none'})`);
    // One warning for the whole night, however often the minimum touched the WATCH line.
    const kinds = [...d.alerts].reverse().map((a) => a.kind);
    check(kinds.join(',') === 'alert,all-clear', `one WATCH alert, then the all-clear (got ${kinds.join(', ')})`);
    const allClear = d.alerts.find((a) => a.kind === 'all-clear')!;
    check(allClear.evening === evening && allClear.predictedMinC === null, "the all-clear belongs to the replayed night and quotes no other night's minimum");
    const warning = d.alerts.find((a) => a.kind === 'alert')!;
    const minC = Math.min(...d.readings.map((r) => r.tempC));
    return {
      scenario: `replay ${evening} (ERA5)`,
      ms: Date.now() - t0,
      readings: total,
      alerts: severities(d.alerts).join(' > ') || 'none',
      notes: [`replayed minimum ${minC} °C; WATCH at ${istTime(warning.ts)} IST with predicted minimum ${warning.predictedMinC} °C`, ...warnings(stack)],
    };
  } finally {
    await stack.close();
  }
}

/** Warnings logged during a run, summarised (the stack logs at warn and above only). */
function warnings(stack: Stack): string[] {
  const counts = new Map<string, number>();
  for (const e of stack.logs) counts.set(`${e.level}: ${e.msg}`, (counts.get(`${e.level}: ${e.msg}`) ?? 0) + 1);
  return [...counts].map(([msg, n]) => `${msg} (x${n})`);
}

function parseSpeed(raw: string): Speed {
  if (raw === 'max') return 'max';
  const n = Number(raw);
  if (n === 60 || n === 600) return n;
  throw new Error(`--speed must be 60, 600 or max (got ${raw})`);
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { runs: { type: 'string', default: '1' }, speed: { type: 'string', default: 'max' } } });
  const runs = Number(values.runs);
  if (!Number.isInteger(runs) || runs < 1 || runs > 20) throw new Error('--runs must be an integer from 1 to 20');
  const speed = parseSpeed(values.speed!);

  for (let run = 1; run <= runs; run += 1) {
    const t0 = Date.now();
    const results = [await frostNight(speed), await quietNight(speed), await replayNight(speed)];
    for (const r of results) {
      log.info('scenario passed', { run, scenario: r.scenario, readings: r.readings, warnings: r.alerts, seconds: +(r.ms / 1000).toFixed(1), notes: r.notes });
    }
    log.info('e2e run passed', { run, of: runs, speed: String(speed), seconds: +((Date.now() - t0) / 1000).toFixed(1) });
  }
}

main().catch((err: unknown) => {
  log.error('e2e failed', { err: err instanceof Error ? err.message : String(err) });
  process.exitCode = 1;
});
