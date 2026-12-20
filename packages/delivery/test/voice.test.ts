import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TelegramError } from '../src/telegram';
import { ffmpegAvailable, mp3ToOggOpus, sendVoiceNote } from '../src/voice';

const mp3 = new Uint8Array(readFileSync(fileURLToPath(new URL('../assets/placeholder-alert.mp3', import.meta.url))));

function fakeTg(voiceOutcomes: ('ok' | TelegramError)[]) {
  const calls: string[] = [];
  let v = 0;
  return {
    calls,
    tg: {
      sendVoice: async (_c: string, _a: Uint8Array, mime: string) => {
        calls.push(`voice:${mime}`);
        const o = voiceOutcomes[v++] ?? 'ok';
        if (o !== 'ok') throw o;
      },
      sendAudio: async () => void calls.push('audio'),
    },
  };
}

const formatRejected = () => new TelegramError('sendVoice', 400, 'Bad Request: wrong file type');

describe('sendVoiceNote', () => {
  it('sends MP3 as a voice note when Telegram accepts it', async () => {
    const f = fakeTg(['ok']);
    expect(await sendVoiceNote(f.tg, '42', mp3, 'caption')).toMatchObject({ method: 'voice-mp3' });
  });

  it('converts to OGG/Opus when MP3 is rejected and ffmpeg is available', async () => {
    const f = fakeTg([formatRejected(), 'ok']);
    expect(await sendVoiceNote(f.tg, '42', mp3, 'c', { canConvert: () => true, convert: async (a) => a })).toMatchObject({ method: 'voice-ogg' });
    expect(f.calls).toEqual(['voice:audio/mpeg', 'voice:audio/ogg']);
  });

  it('falls back to a plain audio file without ffmpeg', async () => {
    const f = fakeTg([formatRejected()]);
    expect(await sendVoiceNote(f.tg, '42', mp3, 'c', { canConvert: () => false })).toMatchObject({ method: 'audio-mp3' });
  });

  it('lets retryable errors through to the failure handler', async () => {
    const f = fakeTg([new TelegramError('sendVoice', 503, 'unavailable')]);
    await expect(sendVoiceNote(f.tg, '42', mp3, 'c')).rejects.toMatchObject({ status: 503 });
  });

  it.runIf(ffmpegAvailable())('really converts MP3 to an OGG/Opus stream with ffmpeg', async () => {
    const ogg = await mp3ToOggOpus(mp3);
    expect(Buffer.from(ogg.slice(0, 4)).toString('ascii')).toBe('OggS');
  });
});
