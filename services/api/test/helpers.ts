import { createLogger, type Logger } from '@pala/core';
import type { HttpEvent } from '../src/http/types';

export const silentLog: Logger = createLogger({ component: 'test', sink: () => undefined });

export function httpEvent(
  method: string,
  path: string,
  opts: { body?: unknown; headers?: Record<string, string>; query?: Record<string, string>; rawBody?: string } = {},
): HttpEvent {
  return {
    rawPath: path,
    requestContext: { http: { method, path } },
    headers: opts.headers ?? {},
    queryStringParameters: opts.query,
    body: opts.rawBody ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
  };
}

/** A controllable wall clock for tests. */
export function fixedClock(iso: string): { now: () => Date; set: (iso: string) => void } {
  let current = new Date(iso);
  return { now: () => new Date(current), set: (next) => (current = new Date(next)) };
}
