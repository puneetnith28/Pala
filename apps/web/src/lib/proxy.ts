/**
 * The dashboard reaches the Pala API through its own server (same origin, no CORS, and the API
 * address stays server-side). Only these read-only paths are forwarded; anything else, including
 * every /admin and POST route, is refused before a request leaves the dashboard.
 */
const ALLOWED_GET_PATHS: readonly RegExp[] = [
  /^status$/,
  /^readings$/,
  /^readings\/latest$/,
  /^predictions\/latest$/,
  /^alerts$/,
  /^forecast$/,
  /^advisories$/,
  /^demo$/,
  /^agent\/trace\/latest$/,
  /^devices\/[a-z0-9][a-z0-9-]{1,63}\/health$/,
  /^audio\/[a-f0-9]{32}(\.mp3)?$/,
];

/** Query parameter names the API understands; others are dropped. */
const ALLOWED_QUERY = new Set(['deviceId', 'fieldId', 'from', 'to', 'limit']);
const MAX_QUERY_VALUE = 64;

export function isAllowedApiPath(segments: readonly string[]): boolean {
  if (segments.some((s) => s === '' || s === '.' || s === '..' || s.includes('/') || s.includes('\\'))) return false;
  const path = segments.join('/');
  return ALLOWED_GET_PATHS.some((re) => re.test(path));
}

export function forwardedQuery(params: URLSearchParams): string {
  const kept = new URLSearchParams();
  for (const [key, value] of params) {
    if (ALLOWED_QUERY.has(key) && value.length <= MAX_QUERY_VALUE) kept.append(key, value);
  }
  const s = kept.toString();
  return s ? `?${s}` : '';
}

/** Base URL of the API (server-side only). Must be http(s). */
export function apiBaseUrl(env: Record<string, string | undefined> = process.env): string {
  const raw = env.PALA_API_URL?.trim() || 'http://localhost:3000';
  const url = new URL(raw);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('PALA_API_URL must be an http(s) URL');
  return url.origin + url.pathname.replace(/\/+$/, '');
}
