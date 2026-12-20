import { createHash, timingSafeEqual } from 'node:crypto';
import type { AudioCache } from '@pala/delivery/audio-cache';
import { z } from 'zod';

export type VoiceSynthesizer = (text: string) => Promise<Uint8Array>;
import { errorResult, json } from '../http/responses';
import type { Handler } from '../http/types';

const DEFAULT_TEST_TEXT = 'पाला सिस्टम आवाज़ परीक्षण सफल रहा।';

const TestVoiceBody = z.object({
  text: z.string().trim().min(1).max(200).optional(),
});

export interface TestVoiceDeps {
  adminApiKey?: string;
  synthesizer: VoiceSynthesizer;
  audioCache: AudioCache;
}

/**
 * POST /test-voice: admin-only isolated voice pipeline test.
 * Synthesizes a short Hindi message via Polly and stores it in the private audio cache
 * without creating alerts, predictions, or Telegram messages.
 */
export function createTestVoiceHandler(deps: TestVoiceDeps): Handler {
  return async (event) => {
    const key = event.headers?.['x-admin-key'];
    const a = key ? Buffer.from(key) : undefined;
    const b = deps.adminApiKey ? Buffer.from(deps.adminApiKey) : undefined;
    if (!a || !b || a.length !== b.length || !timingSafeEqual(a, b)) {
      return errorResult(401, 'unauthorized');
    }

    let raw: unknown = {};
    if (event.body) {
      try {
        raw = JSON.parse(event.body);
      } catch {
        return errorResult(400, 'invalid json');
      }
    }
    const parsed = TestVoiceBody.safeParse(raw);
    if (!parsed.success) return errorResult(400, parsed.error.flatten());

    const text = parsed.data.text ?? DEFAULT_TEST_TEXT;
    const audio = await deps.synthesizer(text);
    const audioKey = createHash('sha256').update(text).digest('hex').slice(0, 32);
    await deps.audioCache.write(audioKey, audio);

    return json(200, {
      ok: true,
      key: audioKey,
      bytes: audio.byteLength,
      contentType: 'audio/mpeg',
      audioPath: `/audio/${audioKey}.mp3`,
    });
  };
}
