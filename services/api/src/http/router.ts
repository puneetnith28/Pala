import type { Logger } from '@pala/core';
import { corsHeaders, errorResult } from './responses';
import type { Handler, HttpEvent, HttpResult } from './types';

export interface Route {
  method: 'GET' | 'POST';
  /** Path template, e.g. `/devices/{deviceId}/health`. */
  path: string;
  handler: Handler;
}

interface CompiledRoute extends Route {
  pattern: RegExp;
  params: string[];
}

function compile(route: Route): CompiledRoute {
  const params: string[] = [];
  const source = route.path
    .split('/')
    .map((segment) => {
      const m = /^\{(\w+)\}$/.exec(segment);
      if (!m) return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      params.push(m[1]!);
      return '([^/]+)';
    })
    .join('/');
  return { ...route, pattern: new RegExp(`^${source}$`), params };
}

/**
 * Minimal router shared by the Express adapter, SAM and tests. Adds CORS headers for allowed
 * origins, answers preflight requests, and turns thrown errors into a logged 500 that never
 * exposes internals.
 */
export function createRouter(routes: readonly Route[], log: Logger, allowedOrigins?: readonly string[]): Handler {
  const compiled = routes.map(compile);

  const withCors = (event: HttpEvent, result: HttpResult): HttpResult => ({
    ...result,
    headers: { ...result.headers, ...corsHeaders(event.headers.origin, allowedOrigins) },
  });

  return async (incoming) => {
    // API Gateway lower-cases header names, but other front ends (for example `sam local`,
    // which runs on Flask) do not. Normalise once so every handler sees the same shape.
    const headers = Object.fromEntries(Object.entries(incoming.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    const event: HttpEvent = { ...incoming, headers };
    const method = event.requestContext.http.method.toUpperCase();
    const path = event.rawPath.length > 1 ? event.rawPath.replace(/\/+$/, '') : event.rawPath;
    const matches = compiled
      .map((route) => ({ route, m: route.pattern.exec(path) }))
      .filter((x): x is { route: CompiledRoute; m: RegExpExecArray } => x.m !== null);

    if (matches.length === 0) return withCors(event, errorResult(404, 'not found'));
    if (method === 'OPTIONS') return withCors(event, { statusCode: 204, headers: {}, body: '' });

    const hit = matches.find((x) => x.route.method === method);
    if (!hit) return withCors(event, errorResult(405, 'method not allowed'));

    const pathParameters = Object.fromEntries(hit.route.params.map((name, i) => [name, decodeURIComponent(hit.m[i + 1]!)]));
    try {
      return withCors(event, await hit.route.handler({ ...event, pathParameters }));
    } catch (err) {
      log.error('unhandled handler error', { method, path: hit.route.path, err });
      return withCors(event, errorResult(500, 'internal error'));
    }
  };
}
