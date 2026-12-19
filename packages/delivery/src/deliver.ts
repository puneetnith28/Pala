import type { AudioCache } from './audio-cache';
import { synthesizeCached } from './audio-cache';
import type { SpeechSynthesizer } from './polly';
import { buildSpeech } from './speech';
import type { TelegramClient } from './telegram';
import { type VoiceMethod, sendVoiceNote } from './voice';
import { type RetryOptions, withRetry } from './retry';

/**
 * Sends one alert: Hindi + English text, then a Hindi voice note. Senders are swappable: the
 * Telegram sender delivers for real; the dry-run sender records exactly what would have been
 * sent (the default, so a demo or test never messages anyone by accident).
 */

export interface AlertMessage {
  headlineHi: string;
  bodyHi: string;
  headlineEn: string;
  bodyEn: string;
  uncertaintyNoteHi?: string;
  uncertaintyNoteEn?: string;
  /** "Source: ..." lines for the cited advisories. */
  sources: string[];
}

export interface Sender {
  readonly mode: 'live' | 'dry-run';
  sendText(text: string): Promise<void>;
  sendVoice(mp3: Uint8Array, caption: string): Promise<VoiceMethod | 'dry-run'>;
}

export function createTelegramSender(client: Pick<TelegramClient, 'sendText' | 'sendVoice' | 'sendAudio'>, chatId: string): Sender {
  return {
    mode: 'live',
    sendText: async (text) => void (await client.sendText(chatId, text)),
    sendVoice: (mp3, caption) => sendVoiceNote(client, chatId, mp3, caption),
  };
}

export interface DryRunRecord {
  channel: 'text' | 'voice';
  text: string;
  bytes?: number;
}

export function createDryRunSender(): Sender & { records: DryRunRecord[] } {
  const records: DryRunRecord[] = [];
  return {
    mode: 'dry-run',
    records,
    sendText: async (text) => void records.push({ channel: 'text', text }),
    sendVoice: async (mp3, caption) => {
      records.push({ channel: 'voice', text: caption, bytes: mp3.byteLength });
      return 'dry-run';
    },
  };
}

/** Telegram text: Hindi first (the farmer's language), then English, then sources. */
export function composeText(m: AlertMessage): string {
  const hi = [m.headlineHi, m.bodyHi, m.uncertaintyNoteHi].filter(Boolean).join('\n');
  const en = [m.headlineEn, m.bodyEn, m.uncertaintyNoteEn].filter(Boolean).join('\n');
  return [hi, en, ...m.sources].join('\n\n');
}

/** Spoken Hindi in priority order: headline, body sentences, uncertainty note. */
export function speechFor(m: AlertMessage): string {
  const sentences = m.bodyHi.split(/[।]/).map((s) => s.trim()).filter(Boolean);
  return buildSpeech([m.headlineHi, ...sentences, ...(m.uncertaintyNoteHi ? [m.uncertaintyNoteHi] : [])]);
}

export type ChannelStatus = 'sent' | 'dry-run' | 'failed' | 'skipped';

export interface DeliveryResult {
  status: 'delivered' | 'partial' | 'failed' | 'dry-run';
  channels: { text: ChannelStatus; voice: ChannelStatus };
  voiceMethod?: VoiceMethod | 'dry-run';
  audioRef?: string;
  voice?: string;
  placeholderAudio?: boolean;
  transcriptHi: string;
  errors: string[];
}

export function overallStatus(text: ChannelStatus, voice: ChannelStatus, mode: Sender['mode']): DeliveryResult['status'] {
  if (mode === 'dry-run') return 'dry-run';
  if (text === 'sent' && (voice === 'sent' || voice === 'skipped')) return 'delivered';
  if (text === 'sent' || voice === 'sent') return 'partial';
  return 'failed';
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** One delivery attempt (no retries here; see failure handling). */
export async function deliverOnce(args: {
  message: AlertMessage;
  sender: Sender;
  synth: SpeechSynthesizer;
  cache: AudioCache;
  expectedVoice?: { voice: string; engine: string };
  retry?: RetryOptions;
  /** Only (re)send these channels; used when recovering a partly failed alert. */
  channels?: { text: boolean; voice: boolean };
}): Promise<DeliveryResult> {
  const want = args.channels ?? { text: true, voice: true };
  const errors: string[] = [];
  const transcriptHi = speechFor(args.message);
  const ok: ChannelStatus = args.sender.mode === 'dry-run' ? 'dry-run' : 'sent';
  let text: ChannelStatus = want.text ? 'failed' : 'skipped';
  if (want.text) {
    try {
      await withRetry(() => args.sender.sendText(composeText(args.message)), args.retry);
      text = ok;
    } catch (e) {
      errors.push(`text: ${errText(e)}`);
    }
  }

  let voice: ChannelStatus = want.voice ? 'failed' : 'skipped';
  let audio;
  let voiceMethod: DeliveryResult['voiceMethod'];
  if (want.voice) {
    try {
      const clip = await withRetry(() => synthesizeCached(args.synth, args.cache, transcriptHi, args.expectedVoice ?? { voice: 'Kajal', engine: 'neural' }), args.retry);
      audio = clip;
      voiceMethod = await withRetry(() => args.sender.sendVoice(clip.audio, args.message.headlineHi), args.retry);
      voice = ok;
    } catch (e) {
      errors.push(`voice: ${errText(e)}`);
    }
  }

  return {
    status: overallStatus(text, voice, args.sender.mode),
    channels: { text, voice },
    voiceMethod,
    audioRef: audio?.key,
    voice: audio?.voice,
    placeholderAudio: audio?.placeholder,
    transcriptHi,
    errors,
  };
}
