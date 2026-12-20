import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GetObjectCommand, NoSuchKey, PutObjectCommand, S3ServiceException } from '@aws-sdk/client-s3';
import { audioKey, createAudioCache, createS3AudioCache, type S3Like, synthesizeCached } from '../src/audio-cache';
import type { SpeechSynthesizer } from '../src/polly';

function countingSynth(voice: 'Kajal' | 'Aditi' = 'Kajal'): SpeechSynthesizer & { calls: number } {
  const s = {
    calls: 0,
    synthesize: async () => {
      s.calls++;
      return { audio: new Uint8Array([1, 2, 3]), mime: 'audio/mpeg' as const, voice, engine: voice === 'Kajal' ? ('neural' as const) : ('standard' as const), placeholder: false };
    },
  };
  return s;
}

describe('audio cache', () => {
  it('synthesises once and serves the second request from disk', async () => {
    const cache = createAudioCache(mkdtempSync(join(tmpdir(), 'pala-audio-')));
    const synth = countingSynth();
    const a = await synthesizeCached(synth, cache, 'आज रात पाला', { voice: 'Kajal', engine: 'neural' });
    const b = await synthesizeCached(synth, cache, 'आज रात पाला', { voice: 'Kajal', engine: 'neural' });
    expect(synth.calls).toBe(1);
    expect([a.cached, b.cached]).toEqual([false, true]);
    expect(b.key).toBe(a.key);
  });

  it('keys by text, voice and engine, and stores fallback audio under its own voice', async () => {
    expect(audioKey('x', 'Kajal', 'neural')).not.toBe(audioKey('x', 'Aditi', 'standard'));
    const cache = createAudioCache(mkdtempSync(join(tmpdir(), 'pala-audio-')));
    const out = await synthesizeCached(countingSynth('Aditi'), cache, 'x', { voice: 'Kajal', engine: 'neural' });
    expect(out.key).toBe(audioKey('x', 'Aditi', 'standard'));
    expect(await cache.read(audioKey('x', 'Kajal', 'neural'))).toBeUndefined();
  });

  it('rejects malformed keys, blocking path traversal', async () => {
    const cache = createAudioCache(mkdtempSync(join(tmpdir(), 'pala-audio-')));
    expect(await cache.read('../../etc/passwd')).toBeUndefined();
    await expect(cache.write('../evil', new Uint8Array())).rejects.toThrow(/invalid audio key/);
  });

  it('clears all clips for a demo reset', async () => {
    const cache = createAudioCache(mkdtempSync(join(tmpdir(), 'pala-audio-')));
    await synthesizeCached(countingSynth(), cache, 'a', { voice: 'Kajal', engine: 'neural' });
    await synthesizeCached(countingSynth(), cache, 'b', { voice: 'Kajal', engine: 'neural' });
    expect(cache.clear()).toBe(2);
  });
});

/** A stand-in for S3 that keeps objects in a Map and answers the way S3 does. */
function fakeS3(failWith?: Error) {
  const objects = new Map<string, { body: Uint8Array; contentType?: string }>();
  const client: S3Like = {
    async send(cmd) {
      if (failWith) throw failWith;
      if (cmd instanceof PutObjectCommand) {
        objects.set(`${cmd.input.Bucket}/${cmd.input.Key}`, { body: cmd.input.Body as Uint8Array, contentType: cmd.input.ContentType });
        return {};
      }
      if (cmd instanceof GetObjectCommand) {
        const o = objects.get(`${cmd.input.Bucket}/${cmd.input.Key}`);
        if (!o) throw new NoSuchKey({ message: 'The specified key does not exist.', $metadata: { httpStatusCode: 404 } });
        return { Body: { transformToByteArray: async () => o.body } };
      }
      throw new Error('unexpected command');
    },
  };
  return { client, objects };
}

describe('S3 audio cache (the deployed one: shared by every Lambda container)', () => {
  it('stores clips as audio/<key>.mp3 and reads them back', async () => {
    const s3 = fakeS3();
    const cache = createS3AudioCache({ bucket: 'clips', client: s3.client });
    const out = await synthesizeCached(countingSynth(), cache, 'आज रात पाला', { voice: 'Kajal', engine: 'neural' });
    expect([...s3.objects.keys()]).toEqual([`clips/audio/${out.key}.mp3`]);
    expect(s3.objects.get(`clips/audio/${out.key}.mp3`)?.contentType).toBe('audio/mpeg');
    // A second container, same bucket: served from S3, not synthesised again.
    const synth = countingSynth();
    const again = await synthesizeCached(synth, createS3AudioCache({ bucket: 'clips', client: s3.client }), 'आज रात पाला', { voice: 'Kajal', engine: 'neural' });
    expect([again.cached, synth.calls]).toEqual([true, 0]);
  });

  it('reads a missing clip as undefined', async () => {
    expect(await createS3AudioCache({ bucket: 'clips', client: fakeS3().client }).read(audioKey('x', 'Kajal', 'neural'))).toBeUndefined();
  });

  it('throws on any other failure, so access denied is never mistaken for "not cached"', async () => {
    const denied = new S3ServiceException({ name: 'AccessDenied', $fault: 'client', message: 'Access Denied', $metadata: { httpStatusCode: 403 } });
    const cache = createS3AudioCache({ bucket: 'clips', client: fakeS3(denied).client });
    await expect(cache.read(audioKey('x', 'Kajal', 'neural'))).rejects.toThrow('Access Denied');
    await expect(cache.write(audioKey('x', 'Kajal', 'neural'), new Uint8Array([1]))).rejects.toThrow('Access Denied');
  });

  it('rejects malformed keys before calling S3', async () => {
    const cache = createS3AudioCache({ bucket: 'clips', client: fakeS3(new Error('must not be called')).client });
    expect(await cache.read('../x')).toBeUndefined();
    await expect(cache.write('../x', new Uint8Array())).rejects.toThrow(/invalid audio key/);
  });
});
