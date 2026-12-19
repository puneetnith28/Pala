import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { audioKey, createAudioCache, synthesizeCached } from '../src/audio-cache';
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
    expect(cache.read(audioKey('x', 'Kajal', 'neural'))).toBeUndefined();
  });

  it('rejects malformed keys, blocking path traversal', () => {
    const cache = createAudioCache(mkdtempSync(join(tmpdir(), 'pala-audio-')));
    expect(cache.read('../../etc/passwd')).toBeUndefined();
    expect(() => cache.write('../evil', new Uint8Array())).toThrow(/invalid audio key/);
  });

  it('clears all clips for a demo reset', async () => {
    const cache = createAudioCache(mkdtempSync(join(tmpdir(), 'pala-audio-')));
    await synthesizeCached(countingSynth(), cache, 'a', { voice: 'Kajal', engine: 'neural' });
    await synthesizeCached(countingSynth(), cache, 'b', { voice: 'Kajal', engine: 'neural' });
    expect(cache.clear()).toBe(2);
  });
});
