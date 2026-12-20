import { spawn, spawnSync } from 'node:child_process';
import { TelegramError, type TelegramClient, messageIdOf } from './telegram';

/**
 * Voice-note delivery. Telegram documents MP3, M4A and OGG/Opus for sendVoice. MP3 is tried first;
 * if Telegram rejects the format (400), the clip is converted to OGG/Opus with ffmpeg when it is
 * installed, otherwise it is sent as a plain audio file. Retryable errors (429, 5xx, network)
 * are left to the delivery failure handler.
 */

export type VoiceMethod = 'voice-mp3' | 'voice-ogg' | 'audio-mp3';

/** How the voice note went out, and the message id Telegram gave the call that carried it. */
export interface VoiceSend {
  method: VoiceMethod;
  messageId?: number;
}

export function ffmpegAvailable(): boolean {
  try {
    return spawnSync('ffmpeg', ['-version'], { stdio: 'ignore', timeout: 5_000 }).status === 0;
  } catch {
    return false;
  }
}

/** MP3 -> OGG/Opus (mono, 24 kbps) through ffmpeg stdin/stdout; no temporary files. */
export function mp3ToOggOpus(mp3: Uint8Array, timeoutMs = 15_000): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', '-ac', '1', '-c:a', 'libopus', '-b:a', '24k', '-f', 'ogg', 'pipe:1']);
    const chunks: Buffer[] = [];
    const timer = setTimeout(() => {
      ff.kill('SIGKILL');
      reject(new Error('ffmpeg conversion timed out'));
    }, timeoutMs);
    ff.stdout.on('data', (c: Buffer) => chunks.push(c));
    ff.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    ff.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(new Uint8Array(Buffer.concat(chunks)));
      else reject(new Error(`ffmpeg exited with code ${code}`));
    });
    ff.stdin.end(Buffer.from(mp3));
  });
}

export interface VoiceDeliveryOptions {
  canConvert?: () => boolean;
  convert?: (mp3: Uint8Array) => Promise<Uint8Array>;
}

export async function sendVoiceNote(tg: Pick<TelegramClient, 'sendVoice' | 'sendAudio'>, chatId: string, mp3: Uint8Array, caption: string, opts: VoiceDeliveryOptions = {}): Promise<VoiceSend> {
  try {
    return { method: 'voice-mp3', messageId: messageIdOf(await tg.sendVoice(chatId, mp3, 'audio/mpeg', caption)) };
  } catch (err) {
    if (!(err instanceof TelegramError) || err.status !== 400) throw err;
  }
  if ((opts.canConvert ?? ffmpegAvailable)()) {
    try {
      return { method: 'voice-ogg', messageId: messageIdOf(await tg.sendVoice(chatId, await (opts.convert ?? mp3ToOggOpus)(mp3), 'audio/ogg', caption)) };
    } catch (err) {
      if (err instanceof TelegramError && err.retryable) throw err;
    }
  }
  return { method: 'audio-mp3', messageId: messageIdOf(await tg.sendAudio(chatId, mp3, caption)) };
}
