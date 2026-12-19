import { describe, expect, it } from 'vitest';
import { MAX_BODY_BYTES, corsHeaders, errorResult, json, parseJsonBody } from '../src/http/responses';
import type { HttpEvent } from '../src/http/types';

const event = (body?: string, isBase64Encoded = false): HttpEvent => ({
  rawPath: '/readings',
  requestContext: { http: { method: 'POST', path: '/readings' } },
  headers: {},
  body,
  isBase64Encoded,
});

describe('responses', () => {
  it('serialises JSON with no-store caching', () => {
    const r = json(200, { a: 1 });
    expect(r).toEqual({ statusCode: 200, headers: expect.objectContaining({ 'cache-control': 'no-store' }), body: '{"a":1}' });
  });

  it('uses the { error } envelope', () => {
    expect(JSON.parse(errorResult(401, 'unauthorized').body)).toEqual({ error: 'unauthorized' });
  });

  it('returns CORS headers only for allowed origins', () => {
    expect(corsHeaders('http://localhost:3001')['access-control-allow-origin']).toBe('http://localhost:3001');
    expect(corsHeaders('https://evil.example')).toEqual({});
    expect(corsHeaders(undefined)).toEqual({});
  });
});

describe('parseJsonBody', () => {
  it('parses plain and base64 bodies', () => {
    expect(parseJsonBody(event('{"x":1}'))).toEqual({ ok: true, value: { x: 1 } });
    expect(parseJsonBody(event(Buffer.from('{"x":2}').toString('base64'), true))).toEqual({ ok: true, value: { x: 2 } });
  });

  it('maps a missing body and malformed JSON to 400, never 500', () => {
    const missing = parseJsonBody(event());
    const malformed = parseJsonBody(event('{not json'));
    expect(missing.ok || missing.result.statusCode).toBe(400);
    expect(malformed.ok || malformed.result.statusCode).toBe(400);
  });

  it('rejects oversized bodies with 413', () => {
    const big = parseJsonBody(event(`"${'a'.repeat(MAX_BODY_BYTES)}"`));
    expect(big.ok || big.result.statusCode).toBe(413);
  });
});
