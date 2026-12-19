import { describe, expect, it } from 'vitest';
import { apiBaseUrl, forwardedQuery, isAllowedApiPath } from '../src/lib/proxy';

describe('dashboard API proxy allowlist', () => {
  it('forwards the read-only dashboard paths', () => {
    for (const p of ['status', 'readings/latest', 'predictions/latest', 'alerts', 'forecast', 'advisories', 'agent/trace/latest', 'devices/sim-farrukhabad/health', `audio/${'a'.repeat(32)}`]) {
      expect(isAllowedApiPath(p.split('/')), p).toBe(true);
    }
  });

  it('refuses admin, write and traversal paths', () => {
    for (const segs of [['admin', 'run-prediction'], ['admin', 'demo', 'reset'], ['..', 'admin'], ['readings', '..', 'admin'], ['audio', 'not-a-key'], ['devices', 'X', 'health'], ['status', ''], ['a/b']]) {
      expect(isAllowedApiPath(segs), segs.join('/')).toBe(false);
    }
  });

  it('keeps only known query parameters of bounded length', () => {
    const q = new URLSearchParams({ deviceId: 'sim-farrukhabad', limit: '5', evil: 'x', from: 'y'.repeat(100) });
    expect(forwardedQuery(q)).toBe('?deviceId=sim-farrukhabad&limit=5');
    expect(forwardedQuery(new URLSearchParams())).toBe('');
  });

  it('accepts only http(s) API base URLs and strips trailing slashes', () => {
    expect(apiBaseUrl({ PALA_API_URL: 'http://localhost:3000/' })).toBe('http://localhost:3000');
    expect(apiBaseUrl({})).toBe('http://localhost:3000');
    expect(() => apiBaseUrl({ PALA_API_URL: 'file:///etc/passwd' })).toThrow();
  });
});
