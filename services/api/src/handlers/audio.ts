import { AUDIO_KEY, type AudioCache } from '@pala/delivery/audio-cache';
import { errorResult } from '../http/responses';
import type { Handler } from '../http/types';

/**
 * GET /audio/{key}: serves a cached alert clip for the dashboard player (the fallback when
 * Telegram is unavailable). Clips are content-addressed, so they can be cached for a year.
 * The key is validated before any file access.
 */
export function createGetAudioHandler(cache: AudioCache): Handler {
  return async (event) => {
    const key = (event.pathParameters?.key ?? '').replace(/\.mp3$/, '');
    if (!AUDIO_KEY.test(key)) return errorResult(400, 'invalid audio key');
    const audio = await cache.read(key);
    if (!audio) return errorResult(404, 'audio not found');
    return {
      statusCode: 200,
      headers: { 'content-type': 'audio/mpeg', 'content-length': String(audio.byteLength), 'cache-control': 'public, max-age=31536000, immutable' },
      body: Buffer.from(audio).toString('base64'),
      isBase64Encoded: true,
    };
  };
}
