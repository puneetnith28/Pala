import { ApiError, type DeviceHealth, type Prediction, type StoredReading } from './api';

/**
 * Which state banners the Tonight page shows, as a pure function of what the polls returned.
 * The page never blanks: on errors the last good data stays on screen with its age.
 */

/** A reading older than this (wall time since it was received) is stale. */
export const STALE_AFTER_MIN = 5;

export type Banner =
  | { kind: 'api-down' }
  | { kind: 'bad-response' }
  | { kind: 'stale'; minutes: number; lastTs: string }
  | { kind: 'degraded'; reasons: string[] };

export type PageMode = 'loading' | 'waiting' | 'ready' | 'unreachable';

export interface PageState {
  mode: PageMode;
  banners: Banner[];
}

export function pageState(input: {
  statusLoaded: boolean;
  errors: readonly unknown[];
  readings: readonly StoredReading[] | undefined;
  prediction: Prediction | null | undefined;
  health: DeviceHealth | undefined;
  nowMs: number;
}): PageState {
  const banners: Banner[] = [];
  const apiErrors = input.errors.filter((e): e is ApiError => e instanceof ApiError);
  const unreachable = apiErrors.some((e) => e.isUnreachable) || input.errors.some((e) => e !== undefined && !(e instanceof ApiError));
  if (unreachable) banners.push({ kind: 'api-down' });
  else if (apiErrors.some((e) => e.status === 422 || e.status >= 500)) banners.push({ kind: 'bad-response' });

  const latest = input.readings?.at(-1);
  if (latest) {
    const minutes = Math.floor((input.nowMs - Date.parse(latest.receivedAt)) / 60_000);
    const healthStale = input.health?.status === 'stale';
    if (minutes > STALE_AFTER_MIN || healthStale) banners.push({ kind: 'stale', minutes: Math.max(0, minutes), lastTs: latest.ts });
  }

  const p = input.prediction;
  if (p?.degraded) banners.push({ kind: 'degraded', reasons: p.reasons.filter((r) => r.startsWith('degraded')).map((r) => r.replace(/^degraded:\s*/, '')) });

  const hasData = Boolean(latest) || Boolean(p);
  let mode: PageMode;
  if (!input.statusLoaded) mode = unreachable ? 'unreachable' : 'loading';
  else if (hasData) mode = 'ready';
  else if (input.readings === undefined && input.prediction === undefined) mode = unreachable ? 'unreachable' : 'loading';
  else mode = 'waiting';
  return { mode, banners };
}

export type SectionState = 'loading' | 'empty' | 'ready';

/**
 * State of one optional section (an endpoint that answers `null` for "none yet").
 * `undefined` with no error means the request is still in flight: show a placeholder,
 * never "nothing yet", or the page briefly claims there is no estimate when there is one.
 */
export function sectionState(data: unknown, error: unknown): SectionState {
  if (data) return 'ready';
  if (data === undefined && !error) return 'loading';
  return 'empty';
}
