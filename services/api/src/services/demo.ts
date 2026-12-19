import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type DataMode, type Logger, type ReadingInput, addDays, istDate, nightWindow } from '@pala/core';
import { type Emission, SCENARIO_IDS, SCENARIOS, buildReplay, generateNight, isScenarioId, parseHourlyCsv, runEmissions } from '@pala/sim';

/**
 * Demo controller for repeatable takes: plays a simulated scenario (DATA_MODE=simulated) or a
 * historic replay night (DATA_MODE=replay) into the API in-process, at a chosen speed, and resets
 * the in-memory store between takes. It never runs with a live probe: the data mode decides which
 * sources exist, so a demo cannot mislabel its data.
 */

export const DEMO_SPEEDS = [60, 600, 'max'] as const;
export type DemoSpeed = (typeof DEMO_SPEEDS)[number];
/** A take can stop itself once this level has been announced (for capturing a warning on screen). */
export const DEMO_UNTIL = ['WATCH', 'DANGER'] as const;
export type DemoUntil = (typeof DEMO_UNTIL)[number];

export interface DemoSource {
  id: string;
  kind: 'scenario' | 'replay';
  label: string;
}

export type DemoStatus = 'idle' | 'running' | 'finished' | 'stopped' | 'failed';

export interface DemoState {
  status: DemoStatus;
  source?: string;
  speed?: DemoSpeed;
  until?: DemoUntil;
  sent: number;
  total: number;
  startedAt?: string;
  /** Data-time span of the run (the simulated or replayed night). */
  dataFromTs?: string;
  dataToTs?: string;
  error?: string;
}

export interface DemoDeps {
  dataMode: DataMode;
  deviceId: string;
  site: { lat: number; lon: number };
  /** Directory of replay CSVs for the configured site. */
  replayDir: string;
  /** Optional markdown index (docs/REPLAYS.md) used for friendlier replay labels. */
  replayIndexPath?: string;
  /** Posts one reading through the normal ingest path; returns the HTTP status. */
  ingest: (payload: ReadingInput) => Promise<number>;
  /** Resolves when no prediction run is pending (keeps runs in step with data time). */
  idle: () => Promise<void>;
  /** The newest alert, for takes that stop once a level is announced. */
  latestAlert?: () => Promise<{ ts: string; kind?: string; severity: string } | undefined>;
  /** Clears readings, predictions, alerts, risk state, traces and scheduler state. */
  resetStore: () => Promise<void>;
  now: () => Date;
  log: Logger;
  sleep?: (ms: number) => Promise<void>;
}

export class DemoError extends Error {
  constructor(
    readonly statusCode: 400 | 409,
    message: string,
  ) {
    super(message);
    this.name = 'DemoError';
  }
}

class StoppedError extends Error {}

const UNTIL_RANK: Record<string, number> = { WATCH: 1, DANGER: 2 };

const NIGHT_FILE = /^(\d{4}-\d{2}-\d{2})\.csv$/;

function replayLabels(indexPath: string | undefined): Map<string, string> {
  const labels = new Map<string, string>();
  if (!indexPath || !existsSync(indexPath)) return labels;
  for (const line of readFileSync(indexPath, 'utf8').split('\n')) {
    const cells = line.split('|').map((c) => c.trim());
    const evening = cells[2];
    const purpose = cells[8];
    if (evening && /^\d{4}-\d{2}-\d{2}$/.test(evening) && purpose) labels.set(evening, purpose);
  }
  return labels;
}

/** The IST evening a wall-clock instant belongs to: before noon IST it is still last night. */
export function currentEvening(now: Date): string {
  const ist = new Date(now.getTime() + 330 * 60_000);
  const today = istDate(now.toISOString());
  return ist.getUTCHours() < 12 ? addDays(today, -1) : today;
}

export function createDemoController(deps: DemoDeps) {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let state: DemoState = { status: 'idle', sent: 0, total: 0 };
  let stopRequested = false;
  // Resolved by stop(), so a pending pacing sleep ends at once instead of after its delay.
  let wake: () => void = () => undefined;
  let running: Promise<void> | undefined;
  const enabled = deps.dataMode !== 'live';

  const replayNights = (): string[] =>
    existsSync(deps.replayDir)
      ? readdirSync(deps.replayDir)
          .map((f) => f.match(NIGHT_FILE)?.[1])
          .filter((d): d is string => d !== undefined)
          .sort()
      : [];

  function sources(): DemoSource[] {
    if (deps.dataMode === 'simulated') {
      return SCENARIO_IDS.map((id) => ({ id, kind: 'scenario', label: SCENARIOS[id].description }));
    }
    if (deps.dataMode === 'replay') {
      const labels = replayLabels(deps.replayIndexPath);
      return replayNights().map((night) => ({ id: night, kind: 'replay', label: labels.get(night) ?? `Night of ${night}` }));
    }
    return [];
  }

  function emissionsFor(sourceId: string): Emission[] {
    if (deps.dataMode === 'simulated') {
      if (!isScenarioId(sourceId)) throw new DemoError(400, `unknown scenario ${sourceId}`);
      const night = nightWindow(currentEvening(deps.now()), deps.site.lat, deps.site.lon);
      return generateNight({
        scenario: sourceId,
        startTs: night.sunsetTs,
        durationMin: Math.ceil(night.lengthHours * 60) + 30,
        seed: 4,
        deviceId: deps.deviceId,
      });
    }
    if (deps.dataMode === 'replay') {
      if (!replayNights().includes(sourceId)) throw new DemoError(400, `unknown replay night ${sourceId}`);
      const rows = parseHourlyCsv(readFileSync(join(deps.replayDir, `${sourceId}.csv`), 'utf8'));
      return buildReplay({ rows, deviceId: deps.deviceId });
    }
    throw new DemoError(409, 'demo controls are disabled with a live sensor');
  }

  const alertIdentity = (a: { ts: string; kind?: string; severity: string } | undefined) => (a ? `${a.ts}|${a.kind}|${a.severity}` : '');

  /** True once an alert newer than `baseline` reaches the level. Takes without a reset fail safe: they play on. */
  async function levelAnnounced(until: DemoUntil, baseline: string): Promise<boolean> {
    const newest = await deps.latestAlert?.();
    if (!newest || alertIdentity(newest) === baseline) return false;
    return (UNTIL_RANK[newest.severity] ?? 0) >= UNTIL_RANK[until]!;
  }

  async function play(emissions: Emission[], speed: DemoSpeed, until?: DemoUntil): Promise<void> {
    try {
      const baseline = until ? alertIdentity(await deps.latestAlert?.()) : '';
      await runEmissions(emissions, {
        speed: speed === 'max' ? Number.POSITIVE_INFINITY : speed,
        sleep: async (ms) => {
          if (stopRequested) throw new StoppedError();
          await Promise.race([sleep(ms), new Promise<void>((resolve) => (wake = resolve))]);
          if (stopRequested) throw new StoppedError();
        },
        sink: async (payload) => {
          if (stopRequested) throw new StoppedError();
          const status = await deps.ingest(payload);
          await deps.idle();
          state = { ...state, sent: state.sent + 1 };
          if (until && (await levelAnnounced(until, baseline))) throw new StoppedError();
          return status;
        },
      });
      state = { ...state, status: 'finished' };
      deps.log.info('demo finished', { source: state.source, sent: state.sent });
    } catch (err) {
      if (err instanceof StoppedError) {
        state = { ...state, status: 'stopped' };
        deps.log.info('demo stopped', { source: state.source, sent: state.sent, until: state.until });
        return;
      }
      state = { ...state, status: 'failed', error: err instanceof Error ? err.message : 'demo run failed' };
      deps.log.error('demo failed', { source: state.source, err });
    }
  }

  async function stop(): Promise<void> {
    if (!running) return;
    stopRequested = true;
    wake();
    await running;
    running = undefined;
    stopRequested = false;
  }

  return {
    enabled,
    sources,
    state: (): DemoState => ({ ...state }),

    start(sourceId: string, speed: DemoSpeed, until?: DemoUntil): DemoState {
      if (!enabled) throw new DemoError(409, 'demo controls are disabled with a live sensor');
      if (state.status === 'running') throw new DemoError(409, 'a demo run is already in progress; stop or reset it first');
      const emissions = emissionsFor(sourceId);
      if (emissions.length === 0) throw new DemoError(400, 'the selected night has no readings');
      state = {
        status: 'running',
        source: sourceId,
        speed,
        ...(until ? { until } : {}),
        sent: 0,
        total: emissions.length,
        startedAt: deps.now().toISOString(),
        dataFromTs: emissions[0]!.payload.ts,
        dataToTs: emissions.at(-1)!.payload.ts,
      };
      deps.log.info('demo started', { source: sourceId, speed: String(speed), readings: emissions.length });
      running = play(emissions, speed, until);
      return { ...state };
    },

    stop,

    /** Stops any run and clears the store, so the next take starts from a known empty state. */
    async reset(): Promise<DemoState> {
      if (!enabled) throw new DemoError(409, 'demo controls are disabled with a live sensor');
      await stop();
      await deps.idle();
      await deps.resetStore();
      state = { status: 'idle', sent: 0, total: 0 };
      deps.log.info('demo reset');
      return { ...state };
    },

    /** For tests and shutdown: resolves when the current run (if any) has ended. */
    settled: (): Promise<void> => running ?? Promise.resolve(),
  };
}

export type DemoController = ReturnType<typeof createDemoController>;
