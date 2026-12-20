import { mkdtempSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, beforeAll } from 'vitest';
import { audioKey, createAudioCache } from '@pala/delivery/audio-cache';
import { createApp } from '../src/app';
import { createExpressApp } from '../src/http/express-adapter';
import { createMemoryRepo } from '../src/repo/memory-repo';
import { httpEvent, silentLog } from './helpers';

const clip = new Uint8Array(readFileSync(fileURLToPath(new URL('../../../packages/delivery/assets/placeholder-alert.mp3', import.meta.url))));

describe('GET /audio/{key}', () => {
  const cache = createAudioCache(mkdtempSync(join(tmpdir(), 'pala-audio-api-')));
  const key = audioKey('आज रात पाला', 'placeholder', 'none');
  beforeAll(() => cache.write(key, clip));
  const app = createApp({ repo: createMemoryRepo(), deviceKeys: new Map(), defaultFieldId: 'field-1', now: () => new Date(), log: silentLog, audioCache: cache });

  it('serves the clip as base64 audio/mpeg with long-lived caching', async () => {
    const res = await app(httpEvent('GET', `/audio/${key}.mp3`));
    expect(res).toMatchObject({ statusCode: 200, isBase64Encoded: true });
    expect(res.headers['content-type']).toBe('audio/mpeg');
    expect(res.headers['cache-control']).toMatch(/immutable/);
    expect(Buffer.from(res.body, 'base64').equals(Buffer.from(clip))).toBe(true);
  });

  it('returns 404 for an unknown clip and 400 for a malformed or traversal key', async () => {
    expect((await app(httpEvent('GET', `/audio/${'0'.repeat(32)}`))).statusCode).toBe(404);
    expect((await app(httpEvent('GET', '/audio/..%2F..%2Fetc%2Fpasswd'))).statusCode).toBe(400);
  });

  it('delivers the real bytes through the Express dev server (browser playback path)', async () => {
    const server = createExpressApp(app).listen(0);
    await new Promise<void>((r) => server.once('listening', () => r()));
    try {
      const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/audio/${key}.mp3`);
      expect(res.headers.get('content-type')).toBe('audio/mpeg');
      expect(Buffer.from(await res.arrayBuffer()).equals(Buffer.from(clip))).toBe(true);
    } finally {
      server.close();
    }
  });
});
