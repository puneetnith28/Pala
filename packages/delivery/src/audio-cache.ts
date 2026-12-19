import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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

export interface AudioCache {
  read(key: string): Uint8Array | undefined;
  write(key: string, audio: Uint8Array): void;
  clear(): number;
}

export function createAudioCache(dir: string): AudioCache {
  const path = (key: string) => {
    if (!AUDIO_KEY.test(key)) throw new Error('invalid audio key'); // also blocks path traversal
    return join(dir, `${key}.mp3`);
  };
  return {
    read: (key) => (AUDIO_KEY.test(key) && existsSync(path(key)) ? new Uint8Array(readFileSync(path(key))) : undefined),
    write(key, audio) {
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

/** The voice the synthesiser would use first, for the cache key (Polly: Kajal neural). */
export interface CachedSpeech extends SpeechResult {
  key: string;
  cached: boolean;
}

export async function synthesizeCached(synth: SpeechSynthesizer, cache: AudioCache, text: string, expected: { voice: string; engine: string }): Promise<CachedSpeech> {
  const key = audioKey(text, expected.voice, expected.engine);
  const hit = cache.read(key);
  if (hit) return { key, audio: hit, mime: 'audio/mpeg', voice: expected.voice as SpeechResult['voice'], engine: expected.engine as SpeechResult['engine'], placeholder: expected.voice === 'placeholder', cached: true };
  const result = await synth.synthesize(text);
  // Store under the voice actually used, so a fallback voice never shadows the preferred one.
  const actualKey = audioKey(text, result.voice, result.engine);
  cache.write(actualKey, result.audio);
  return { ...result, key: actualKey, cached: false };
}
