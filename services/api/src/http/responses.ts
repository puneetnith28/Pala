import type { HttpEvent, HttpResult } from './types';

/** Origins allowed to call the API from a browser during local development. */
export const LOCAL_ALLOWED_ORIGINS = ['http://localhost:3001', 'http://localhost:3000', 'http://127.0.0.1:3001'];
export const MAX_BODY_BYTES = 8 * 1024;

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };

export function json(statusCode: number, body: unknown, headers: Record<string, string> = {}): HttpResult {
  return { statusCode, headers: { ...JSON_HEADERS, ...headers }, body: JSON.stringify(body) };
}

export function errorResult(statusCode: number, error: string | object): HttpResult {
  return json(statusCode, { error });
}

/** CORS headers for an allowed origin; none for others (the browser then blocks the call). */
export function corsHeaders(origin: string | undefined, allowed: readonly string[] = LOCAL_ALLOWED_ORIGINS): Record<string, string> {
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type,x-api-key,x-admin-key',
    'access-control-max-age': '600',
    vary: 'origin',
  };
}

export type BodyParse = { ok: true; value: unknown } | { ok: false; result: HttpResult };

/** Decodes and parses a JSON body, mapping every failure to a 400 or 413 instead of a 500. */
export function parseJsonBody(event: HttpEvent): BodyParse {
  const raw = event.isBase64Encoded && event.body ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
  if (!raw) return { ok: false, result: errorResult(400, 'request body is required') };
  if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
    return { ok: false, result: errorResult(413, `request body exceeds ${MAX_BODY_BYTES} bytes`) };
  }
  try {
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false, result: errorResult(400, 'request body is not valid JSON') };
  }
}
