import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { createMemoryRepo } from '../src/repo';
import type { Handler } from '../src/http/types';

function makeEvent(overrides: Partial<Parameters<Handler>[0]> = {}): Parameters<Handler>[0] {
  return {
    rawPath: '/test-voice',
    requestContext: { http: { method: 'POST', path: '/test-voice' } },
    headers: {},
    ...overrides,
  };
}

function makeDeps(overrides: Partial<Parameters<typeof createApp>[0]> = {}) {
  return {
    adminApiKey: 'test-admin-secret-key',
    repo: createMemoryRepo(),
    deviceKeys: new Map(),
    defaultFieldId: 'field-1',
    now: () => new Date('2026-12-20T09:00:00Z'),
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), child: vi.fn() },
    audioCache: {
      read: vi.fn().mockResolvedValue(undefined),
      write: vi.fn().mockResolvedValue(undefined),
    },
    synthesizer: vi.fn().mockResolvedValue(new Uint8Array([0xff, 0xfb, 0x90, 0x00])),
    ...overrides,
  };
}

describe('POST /test-voice', () => {
  it('returns 401 when admin key is missing', async () => {
    const app = createApp(makeDeps());
    const res = await app(makeEvent());
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 when admin key is invalid', async () => {
    const app = createApp(makeDeps());
    const res = await app(makeEvent({ headers: { 'x-admin-key': 'wrong-key' } }));
    expect(res.statusCode).toBe(401);
  });

  it('returns 400 on invalid input (text > 200 chars)', async () => {
    const app = createApp(makeDeps());
    const res = await app(
      makeEvent({
        headers: { 'x-admin-key': 'test-admin-secret-key' },
        body: JSON.stringify({ text: 'a'.repeat(201) }),
      }),
    );
    expect(res.statusCode).toBe(400);
  });

  it('synthesizes default Hindi text and writes to audioCache on valid admin request', async () => {
    const deps = makeDeps();
    const app = createApp(deps);
    const res = await app(makeEvent({ headers: { 'x-admin-key': 'test-admin-secret-key' } }));
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body ?? '{}');
    expect(body.ok).toBe(true);
    expect(body.bytes).toBe(4);
    expect(body.contentType).toBe('audio/mpeg');
    expect(body.audioPath).toMatch(/^\/audio\/[a-f0-9]{32}\.mp3$/);
    expect(deps.synthesizer).toHaveBeenCalledOnce();
    expect(deps.audioCache?.write).toHaveBeenCalledOnce();
  });

  it('returns 500 when Polly synthesis fails', async () => {
    const deps = makeDeps({ synthesizer: vi.fn().mockRejectedValue(new Error('Polly down')) });
    const app = createApp(deps);
    const res = await app(makeEvent({ headers: { 'x-admin-key': 'test-admin-secret-key' } }));
    expect(res.statusCode).toBe(500);
  });

  it('returns 500 when S3 upload fails', async () => {
    const deps = makeDeps({
      audioCache: {
        read: vi.fn(),
        write: vi.fn().mockRejectedValue(new Error('S3 down')),
      },
    });
    const app = createApp(deps);
    const res = await app(makeEvent({ headers: { 'x-admin-key': 'test-admin-secret-key' } }));
    expect(res.statusCode).toBe(500);
  });
});
