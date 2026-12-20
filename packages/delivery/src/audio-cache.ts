import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GetObjectCommand, type GetObjectCommandOutput, PutObjectCommand } from '@aws-sdk/client-s3';
import type { SpeechResult, SpeechSynthesizer } from './polly';

/**
 * Disk cache for synthesised speech: the same alert is never synthesised twice, and the
 * dashboard serves clips by key. Keys are hashes of (text, voice, engine); placeholder clips get
 * their own keys so they can never be mistaken for real Polly audio.
 */

export const AUDIO_KEY = /^[a-f0-9]{32}$/;

export function audioKey(text: string, voice: string, engine: string): string {
  return createHash('sha256').update(`${voice}|${engine}|${text}`).digest('hex').slice(0, 32);
}

/**
 * Where synthesised clips live. Async, because the deployed cache is S3: a Lambda's /tmp is
 * private to one container, so a clip written there could not be served by another.
 */
export interface AudioCache {
  read(key: string): Promise<Uint8Array | undefined>;
  write(key: string, audio: Uint8Array): Promise<void>;
}

/** The local disk cache, which also offers a reset (tests and local demos). */
export type DiskAudioCache = AudioCache & { clear(): number };

export function createAudioCache(dir: string): DiskAudioCache {
  const path = (key: string) => {
    if (!AUDIO_KEY.test(key)) throw new Error('invalid audio key'); // also blocks path traversal
    return join(dir, `${key}.mp3`);
  };
  return {
    read: async (key) => (AUDIO_KEY.test(key) && existsSync(path(key)) ? new Uint8Array(readFileSync(path(key))) : undefined),
    async write(key, audio) {
      mkdirSync(dir, { recursive: true });
      const tmp = `${path(key)}.tmp`;
      writeFileSync(tmp, audio);
      renameSync(tmp, path(key));
    },
    clear() {
      if (!existsSync(dir)) return 0;
      const files = readdirSync(dir).filter((f) => f.endsWith('.mp3'));
      for (const f of files) rmSync(join(dir, f));
      return files.length;
    },
  };
}

/** The S3 calls the cache needs; an S3Client satisfies it. */
export interface S3Like {
  send(command: GetObjectCommand | PutObjectCommand): Promise<unknown>;
}

/** S3 says "no such object" this way when the role may list the bucket (the template grants it). */
const isMissing = (err: unknown): boolean => {
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e?.name === 'NoSuchKey' || e?.name === 'NotFound' || e?.$metadata?.httpStatusCode === 404;
};

/**
 * Clips as `audio/<key>.mp3` objects. A missing clip reads as undefined; any other failure
 * (access denied, throttling) is thrown, so it is never mistaken for "not cached".
 */
export function createS3AudioCache(opts: { bucket: string; client: S3Like }): AudioCache {
  const objectKey = (key: string) => {
    if (!AUDIO_KEY.test(key)) throw new Error('invalid audio key');
    return `audio/${key}.mp3`;
  };
  return {
    async read(key) {
      if (!AUDIO_KEY.test(key)) return undefined;
      try {
        const res = (await opts.client.send(new GetObjectCommand({ Bucket: opts.bucket, Key: objectKey(key) }))) as GetObjectCommandOutput;
        if (!res.Body) return undefined;
        return await res.Body.transformToByteArray();
      } catch (err) {
        if (isMissing(err)) return undefined;
        throw err;
      }
    },
    async write(key, audio) {
      await opts.client.send(new PutObjectCommand({ Bucket: opts.bucket, Key: objectKey(key), Body: audio, ContentType: 'audio/mpeg' }));
    },
  };
}

/** The voice the synthesiser would use first, for the cache key (Polly: Kajal neural). */
export interface CachedSpeech extends SpeechResult {
  key: string;
  cached: boolean;
}

export async function synthesizeCached(synth: SpeechSynthesizer, cache: AudioCache, text: string, expected: { voice: string; engine: string }): Promise<CachedSpeech> {
  const key = audioKey(text, expected.voice, expected.engine);
  const hit = await cache.read(key);
  if (hit) return { key, audio: hit, mime: 'audio/mpeg', voice: expected.voice as SpeechResult['voice'], engine: expected.engine as SpeechResult['engine'], placeholder: expected.voice === 'placeholder', cached: true };
  const result = await synth.synthesize(text);
  // Store under the voice actually used, so a fallback voice never shadows the preferred one.
  const actualKey = audioKey(text, result.voice, result.engine);
  await cache.write(actualKey, result.audio);
  return { ...result, key: actualKey, cached: false };
}
