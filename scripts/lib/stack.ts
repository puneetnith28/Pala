/**
 * A complete local Pala stack for end-to-end, soak and failure-injection runs: the real API
 * handlers behind Express on a random port, the data-time scheduler, prediction engine, cited
 * template drafter, delivery with retry and dead letters, audio cache, agent trace and demo
 * controller. Every external dependency (forecast, LLM, speech, Telegram, storage) is
 * injectable, and the defaults are offline: no forecast, template drafter, placeholder audio,
 * dry-run delivery, in-memory store.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SYSTEM_PROMPT, createAlertDrafter, loadAdvisories } from '@pala/agent';
import { type Config, type Logger, createLogger, findSite, loadConfig, parseSites, thresholdsFor } from '@pala/core';
import {
  type DeadLetter,
  type RetryOptions,
  type Sender,
  type SpeechSynthesizer,
  createAudioCache,
  createDryRunSender,
  createMemoryDeadLetterLog,
  createPlaceholderSynthesizer,
} from '@pala/delivery';
import { type Emission, httpSink, runEmissions } from '@pala/sim';
import { createExpressApp } from '../../services/api/src/http/express-adapter';
import type { Repo } from '../../services/api/src/repo/repo';
import { createMemoryRepo } from '../../services/api/src/repo/memory-repo';
import { loadPredictionSetup } from '../../services/api/src/prediction-setup';
import { type LocalRuntime, type PredictionSetup, createLocalRuntime } from '../../services/api/src/runtime';
import { createMemoryTraceStore } from '../../services/api/src/services/agent-trace';

export const DEVICE_KEY = 'e2e-device-key';
export const ADMIN_KEY = 'e2e-admin-key';

export interface LogEntry {
  level: string;
  msg: string;
  [field: string]: unknown;
}

export interface StackOptions {
  dataMode: 'simulated' | 'replay';
  /** Forecast source; default: none, which exercises the engine's no-forecast path. */
  getForecast?: PredictionSetup['getForecast'];
  sender?: Sender;
  synth?: SpeechSynthesizer;
  /** LLM model for the drafter; default: none (the cited template). */
  model?: Parameters<typeof createAlertDrafter>[0]['model'];
  /** Drafter time budget for the LLM before it falls back to the template. */
  drafterTimeoutMs?: number;
  /** Wraps the in-memory repository, to inject storage faults. */
  wrapRepo?: (repo: Repo) => Repo;
  retry?: RetryOptions;
  /** Wall clock; default: the real clock. */
  now?: () => Date;
}

export interface DemoRunState {
  status: string;
  sent: number;
  total: number;
  error?: string;
}

export interface Stack {
  base: string;
  config: Config;
  runtime: LocalRuntime;
  /** Structured log lines at warn and above, for the run report. */
  logs: LogEntry[];
  deadLetters: DeadLetter[];
  /** A fetch for the dashboard client: maps its `/api/pala/...` paths onto this API. */
  dashboardFetch: typeof fetch;
  admin(path: string, body?: unknown): Promise<{ status: number; body: unknown }>;
  site: { lat: number; lon: number };
  /**
   * Posts readings over HTTP with the device key, as the probe does, waiting for each prediction
   * run to finish before the next reading (as real or 60x pacing allows). Returns the statuses.
   */
  postReadings(emissions: readonly Emission[], speed?: number): Promise<Record<string, number>>;
  /** Polls GET /demo until the run leaves `running`; returns the final state. */
  waitForDemo(timeoutMs: number): Promise<DemoRunState>;
  close(): Promise<void>;
}

const POLL_MS = 100;

export async function startStack(opts: StackOptions): Promise<Stack> {
  const deviceId = opts.dataMode === 'replay' ? 'replay-farrukhabad' : 'sim-farrukhabad';
  const config = loadConfig({
    DATA_MODE: opts.dataMode,
    DEVICE_ID: deviceId,
    DEVICE_API_KEYS: `${deviceId}:${DEVICE_KEY}`,
    ADMIN_API_KEY: ADMIN_KEY,
    LOG_LEVEL: 'warn',
  });
  const logs: LogEntry[] = [];
  const log: Logger = createLogger({ component: 'api', level: 'warn', sink: (line) => void logs.push(JSON.parse(line) as LogEntry) });

  const site = findSite(parseSites(JSON.parse(readFileSync('data/sites.json', 'utf8'))), config.siteId);
  const table = loadAdvisories();
  const audioDir = mkdtempSync(join(tmpdir(), 'pala-stack-audio-'));
  const memory = createMemoryRepo();
  const repo = opts.wrapRepo ? opts.wrapRepo(memory) : memory;
  const deadLetter = createMemoryDeadLetterLog();

  const runtime = createLocalRuntime({
    config,
    repo,
    log,
    now: opts.now ?? (() => new Date()),
    prediction: { ...loadPredictionSetup(config), getForecast: opts.getForecast ?? (async () => undefined) },
    alerting: {
      field: { fieldId: config.fieldId, siteName: site.name, crop: site.crop, advisoryRegion: site.advisoryRegion },
      thresholds: thresholdsFor(site.crop),
      table,
      drafter: createAlertDrafter({ table, systemPrompt: SYSTEM_PROMPT, model: opts.model, timeoutMs: opts.drafterTimeoutMs }),
      sender: opts.sender ?? createDryRunSender(),
      synth: opts.synth ?? createPlaceholderSynthesizer(),
      cache: createAudioCache(audioDir),
      deadLetter,
      retry: opts.retry,
      traceStore: createMemoryTraceStore(),
    },
    demo: {
      site: { lat: site.lat, lon: site.lon },
      replayDir: `data/replays/${site.id}`,
      replayIndexPath: 'docs/REPLAYS.md',
      clearStore: () => memory.clear(),
    },
  });

  const server = createExpressApp(runtime.app).listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', () => resolve());
    server.once('error', reject);
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const dashboardFetch: typeof fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith('/api/pala/')) throw new Error(`dashboard client asked for an unexpected path: ${url}`);
    return fetch(`${base}${url.slice('/api/pala'.length)}`, init);
  };

  async function admin(path: string, body?: unknown) {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-key': ADMIN_KEY },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json().catch(() => undefined)) as unknown };
  }

  async function waitForDemo(timeoutMs: number): Promise<DemoRunState> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const info = (await (await fetch(`${base}/demo`)).json()) as { state: DemoRunState };
      if (info.state.status !== 'running') return info.state;
      if (Date.now() > deadline) throw new Error(`demo still running after ${timeoutMs} ms (${info.state.sent}/${info.state.total} readings)`);
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
  }

  async function postReadings(emissions: readonly Emission[], speed = Number.POSITIVE_INFINITY) {
    const post = httpSink(`${base}/readings`, DEVICE_KEY);
    // Pace a slice from its own first reading, so a night posted in parts keeps real timing.
    const offset = emissions[0]?.emitMinute ?? 0;
    const rebased = emissions.map((e) => ({ ...e, emitMinute: e.emitMinute - offset }));
    const summary = await runEmissions(rebased, {
      speed,
      sink: async (payload) => {
        const status = await post(payload);
        await runtime.idle();
        return status;
      },
    });
    return summary.byStatus;
  }

  async function close() {
    runtime.stop();
    await runtime.demo?.stop();
    await runtime.idle();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(audioDir, { recursive: true, force: true });
  }

  return { base, config, runtime, site: { lat: site.lat, lon: site.lon }, postReadings, logs, deadLetters: deadLetter.entries, dashboardFetch, admin, waitForDemo, close };
}
