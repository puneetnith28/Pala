/**
 * Scheduling of prediction runs. One unit of work (`RunFn`) is triggered by:
 * - an interval timer on WALL time (live sensor mode; EventBridge plays this role on AWS), or
 * - DATA time crossing interval boundaries (simulated and replay modes), so runs follow the
 *   simulated night at any playback speed.
 * Runs never overlap: a trigger that arrives during a run is coalesced into one follow-up run
 * for the newest requested time.
 */

export const DEFAULT_INTERVAL_MIN = 30;
const MS_PER_MINUTE = 60_000;

export interface RunRequest {
  /** Data-time instant the prediction is made for (UTC ISO). */
  nowTs: string;
  reason: 'interval' | 'data-time' | 'manual';
}

export type RunFn = (req: RunRequest) => Promise<void>;

/** Serialises runs and coalesces triggers that arrive while one is in progress. */
export function createSerialRunner(run: RunFn, onError: (err: unknown, req: RunRequest) => void) {
  let running: Promise<void> | undefined;
  let pending: RunRequest | undefined;

  const drain = async (first: RunRequest): Promise<void> => {
    let next: RunRequest | undefined = first;
    while (next) {
      const current: RunRequest = next;
      pending = undefined;
      try {
        await run(current);
      } catch (err) {
        onError(err, current);
      }
      next = pending;
    }
  };

  return {
    /** Starts a run now, or queues it (replacing an older queued request) if one is running. */
    trigger(req: RunRequest): Promise<void> {
      if (running) {
        pending = req;
        return running;
      }
      running = drain(req).finally(() => {
        running = undefined;
      });
      return running;
    },
    idle(): Promise<void> {
      return running ?? Promise.resolve();
    },
  };
}

export interface Timers {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
}

const realTimers: Timers = {
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>),
};

/** Wall-clock scheduler for live mode. */
export function createIntervalScheduler(opts: {
  trigger: (req: RunRequest) => Promise<void>;
  intervalMin?: number;
  now: () => Date;
  timers?: Timers;
}) {
  const timers = opts.timers ?? realTimers;
  const intervalMs = (opts.intervalMin ?? DEFAULT_INTERVAL_MIN) * MS_PER_MINUTE;
  let handle: unknown;
  return {
    start(): void {
      if (handle !== undefined) return;
      handle = timers.setInterval(() => {
        void opts.trigger({ nowTs: opts.now().toISOString(), reason: 'interval' });
      }, intervalMs);
    },
    stop(): void {
      if (handle === undefined) return;
      timers.clearInterval(handle);
      handle = undefined;
    },
  };
}

/**
 * Data-time scheduler for simulated and replay modes: call `observe(ts)` for each stored reading;
 * a run fires the first time data time enters a new interval bucket. Older (late) readings never
 * trigger a run.
 */
export function createDataTimeScheduler(opts: {
  trigger: (req: RunRequest) => Promise<void>;
  intervalMin?: number;
}) {
  const bucketMs = (opts.intervalMin ?? DEFAULT_INTERVAL_MIN) * MS_PER_MINUTE;
  let lastBucket: number | undefined;
  let newestMs: number | undefined;
  return {
    /**
     * `late: true` marks a reading that arrived after newer ones (for example an offline
     * backlog). It cannot open a new bucket, but it changes tonight's inputs, so it requests a
     * re-run at the newest data time; the serial runner coalesces bursts into one run.
     */
    observe(ts: string, late = false): Promise<void> | undefined {
      const ms = Date.parse(ts);
      if (newestMs === undefined || ms > newestMs) newestMs = ms;
      if (late) return opts.trigger({ nowTs: new Date(newestMs).toISOString(), reason: 'data-time' });
      const bucket = Math.floor(ms / bucketMs);
      if (lastBucket !== undefined && bucket <= lastBucket) return undefined;
      lastBucket = bucket;
      return opts.trigger({ nowTs: new Date(ms).toISOString(), reason: 'data-time' });
    },
    reset(): void {
      lastBucket = undefined;
      newestMs = undefined;
    },
  };
}
