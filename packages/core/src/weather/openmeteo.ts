import { z } from 'zod';

/**
 * Shared Open-Meteo plumbing: response validation, hourly-array zipping and a polite HTTP
 * helper (timeout, retry with backoff on 5xx, never retry 429). All requests use timezone=GMT,
 * so times are UTC.
 * Data licence: CC BY 4.0 (attribution required, see THIRD_PARTY.md).
 */

export type FetchFn = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export class OpenMeteoError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'OpenMeteoError';
  }
}

const numOrNull = z.number().nullable();

export const HourlyResponseSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  utc_offset_seconds: z.literal(0),
  hourly: z
    .object({ time: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)) })
    .catchall(z.array(numOrNull)),
});
export type HourlyResponse = z.output<typeof HourlyResponseSchema>;

/** One zipped hour: UTC timestamp plus each requested variable (null where the API has no value). */
export type HourlyRecord = { ts: string } & Record<string, number | null | string>;

/** Converts Open-Meteo's column arrays into per-hour records with canonical UTC timestamps. */
export function zipHourly(resp: HourlyResponse, variables: readonly string[]): HourlyRecord[] {
  const { time, ...columns } = resp.hourly;
  for (const v of variables) {
    const col = columns[v];
    if (!col) throw new OpenMeteoError(`response is missing variable ${v}`);
    if (col.length !== time.length) throw new OpenMeteoError(`variable ${v} has ${col.length} values for ${time.length} hours`);
  }
  return time.map((t, i) => {
    const record: HourlyRecord = { ts: new Date(`${t}:00Z`).toISOString() };
    for (const v of variables) record[v] = columns[v]![i] ?? null;
    return record;
  });
}

export interface FetchOptions {
  fetch?: FetchFn;
  retries?: number;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const DEFAULT_RETRIES = 2;
const DEFAULT_TIMEOUT_MS = 15_000;
const BACKOFF_BASE_MS = 500;
const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** GETs JSON with a timeout; retries network errors and 5xx with exponential backoff; never retries 4xx. */
export async function getJson(url: string, opts: FetchOptions = {}): Promise<unknown> {
  const doFetch = opts.fetch ?? (globalThis.fetch as unknown as FetchFn);
  const retries = opts.retries ?? DEFAULT_RETRIES;
  const sleep = opts.sleep ?? defaultSleep;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await sleep(BACKOFF_BASE_MS * 2 ** (attempt - 1));
    try {
      const res = await doFetch(url, { signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS) });
      if (res.ok) return await res.json();
      if (res.status === 429) throw new OpenMeteoError('rate limited by Open-Meteo (429); not retrying', 429);
      if (res.status < 500) throw new OpenMeteoError(`Open-Meteo request failed with ${res.status}`, res.status);
      lastError = new OpenMeteoError(`Open-Meteo server error ${res.status}`, res.status);
    } catch (err) {
      if (err instanceof OpenMeteoError && err.status !== undefined && err.status < 500) throw err;
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new OpenMeteoError('Open-Meteo request failed');
}

export function buildUrl(base: string, params: Record<string, string | number>): string {
  const url = new URL(base);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  return url.toString();
}
