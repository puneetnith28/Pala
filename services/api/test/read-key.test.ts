import { describe, expect, it } from 'vitest';
import { ConfigError, createLogger, loadConfig } from '@pala/core';
import { createApp } from '../src/app';
import { createMemoryRepo } from '../src/repo/memory-repo';
import { httpEvent } from './helpers';

const READ_KEY = 'a-long-enough-read-key-0123456789';

function app(readApiKey?: string) {
  return createApp({
    repo: createMemoryRepo(),
    deviceKeys: new Map([['device-key-0123456789abcdef', 'pala-dev-1']]),
    defaultFieldId: 'field-1',
    now: () => new Date('2026-12-20T10:00:00Z'),
    log: createLogger({ component: 'test', sink: () => undefined }),
    readApiKey,
  });
}

const READS: [string, Record<string, string>][] = [
  ['/alerts', {}],
  ['/readings/latest', { deviceId: 'pala-dev-1' }],
  ['/predictions/latest', {}],
];

describe('read key on GET routes', () => {
  it('refuses reads without the key, or with a wrong one', async () => {
    const api = app(READ_KEY);
    for (const [path, query] of READS) {
      expect((await api(httpEvent('GET', path, { query }))).statusCode, path).toBe(401);
      expect((await api(httpEvent('GET', path, { query, headers: { 'x-read-key': 'wrong' } }))).statusCode, path).toBe(401);
    }
  });

  it('serves reads with the key, whatever the header case the front end delivers', async () => {
    const api = app(READ_KEY);
    for (const [path, query] of READS) {
      expect((await api(httpEvent('GET', path, { query, headers: { 'x-read-key': READ_KEY } }))).statusCode, path).not.toBe(401);
    }
    expect((await api(httpEvent('GET', '/alerts', { headers: { 'X-Read-Key': READ_KEY } }))).statusCode).toBe(200);
  });

  it('keeps /health open for uptime checks, and leaves ingest on its device key', async () => {
    const api = app(READ_KEY);
    expect((await api(httpEvent('GET', '/health'))).statusCode).toBe(200);
    const res = await api(httpEvent('POST', '/readings', { headers: { 'x-api-key': 'wrong' }, body: {} }));
    expect(res.statusCode).toBe(401);
  });

  it('leaves reads open when no key is configured (local development)', async () => {
    expect((await app()(httpEvent('GET', '/alerts'))).statusCode).toBe(200);
  });

  it('refuses a placeholder read key, and a short one with a live sensor', () => {
    expect(() => loadConfig({ READ_API_KEY: 'replace-with-a-read-key' })).toThrow(ConfigError);
    expect(() => loadConfig({ DATA_MODE: 'live', READ_API_KEY: 'short' })).toThrow(/READ_API_KEY/);
    expect(loadConfig({ DATA_MODE: 'live', READ_API_KEY: READ_KEY }).readApiKey).toBe(READ_KEY);
  });
});
