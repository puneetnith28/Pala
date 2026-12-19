import type { ReadingInput } from '@pala/core';
import type { Emission } from './generate';

export const MS_PER_SIM_MINUTE_AT_1X = 60_000;
const POST_TIMEOUT_MS = 5_000;

/** Where an emitted payload goes. Returns an HTTP-like status (or 0 for a transport error). */
export type Sink = (payload: ReadingInput) => Promise<number>;

export interface RunOptions {
  /** Time acceleration: 1 = real time, 60 = one simulated minute per second, Infinity = no pacing. */
  speed: number;
  sink: Sink;
  sleep?: (ms: number) => Promise<void>;
  nowMs?: () => number;
}

export interface RunSummary {
  sent: number;
  byStatus: Record<string, number>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Sends emissions in order, pacing them by simulated emission minute and speed. */
export async function runEmissions(emissions: readonly Emission[], opts: RunOptions): Promise<RunSummary> {
  if (!(opts.speed > 0)) throw new RangeError('speed must be greater than 0');
  const sleep = opts.sleep ?? defaultSleep;
  const nowMs = opts.nowMs ?? (() => Date.now());
  const msPerMinute = Number.isFinite(opts.speed) ? MS_PER_SIM_MINUTE_AT_1X / opts.speed : 0;
  const startedAt = nowMs();
  const byStatus: Record<string, number> = {};

  for (const emission of emissions) {
    const dueAt = startedAt + emission.emitMinute * msPerMinute;
    const wait = dueAt - nowMs();
    if (wait > 0) await sleep(wait);
    const status = await opts.sink(emission.payload);
    byStatus[String(status)] = (byStatus[String(status)] ?? 0) + 1;
  }
  return { sent: emissions.length, byStatus };
}

/** Sink that POSTs to the Pala API with the device key; transport errors report status 0. */
export function httpSink(url: string, apiKey: string): Sink {
  return async (payload) => {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': apiKey },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(POST_TIMEOUT_MS),
      });
      return res.status;
    } catch {
      return 0;
    }
  };
}

/** Sink that writes one JSON line per payload, for `--dry-run`. */
export function stdoutSink(write: (line: string) => void = (l) => process.stdout.write(`${l}\n`)): Sink {
  return async (payload) => {
    write(JSON.stringify(payload));
    return 200;
  };
}
