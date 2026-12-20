import type { AudioCache } from './audio-cache';
import { synthesizeCached } from './audio-cache';
import type { SpeechSynthesizer } from './polly';
import { buildSpeech } from './speech';
import { type TelegramClient, messageIdOf } from './telegram';
import { type VoiceDeliveryOptions, type VoiceMethod, sendVoiceNote } from './voice';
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

/** What a send returned: the Telegram message id when the API gave one (never the chat or token). */
export interface TextSend {
  messageId?: number;
}

export interface Sender {
  readonly mode: 'live' | 'dry-run';
  sendText(text: string): Promise<TextSend | void>;
  sendVoice(mp3: Uint8Array, caption: string): Promise<{ method: VoiceMethod | 'dry-run'; messageId?: number }>;
}

export function createTelegramSender(client: Pick<TelegramClient, 'sendText' | 'sendVoice' | 'sendAudio'>, chatId: string, voice: VoiceDeliveryOptions = {}): Sender {
  return {
    mode: 'live',
    sendText: async (text) => ({ messageId: messageIdOf(await client.sendText(chatId, text)) }),
    sendVoice: (mp3, caption) => sendVoiceNote(client, chatId, mp3, caption, voice),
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
      return { method: 'dry-run' as const };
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

/** Proof of a real send for one channel: Telegram's message id and when it was sent (wall clock). */
export interface ChannelReceipt {
  messageId: number;
  sentAt: string;
  method?: VoiceMethod;
}

export interface DeliveryReceipts {
  text?: ChannelReceipt;
  voice?: ChannelReceipt;
}

export interface DeliveryResult {
  status: 'delivered' | 'partial' | 'failed' | 'dry-run';
  /** Only for channels really sent with a message id; never present for a dry run. */
  receipts?: DeliveryReceipts;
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
  /** Wall clock for the receipts' send times. */
  now?: () => Date;
}): Promise<DeliveryResult> {
  const now = args.now ?? (() => new Date());
  const receipts: DeliveryReceipts = {};
  const want = args.channels ?? { text: true, voice: true };
  const errors: string[] = [];
  const transcriptHi = speechFor(args.message);
  const ok: ChannelStatus = args.sender.mode === 'dry-run' ? 'dry-run' : 'sent';
  let text: ChannelStatus = want.text ? 'failed' : 'skipped';
  if (want.text) {
    try {
      const sent = await withRetry(() => args.sender.sendText(composeText(args.message)), args.retry);
      text = ok;
      if (args.sender.mode === 'live' && sent && sent.messageId !== undefined) receipts.text = { messageId: sent.messageId, sentAt: now().toISOString() };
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
      const sent = await withRetry(() => args.sender.sendVoice(clip.audio, args.message.headlineHi), args.retry);
      voiceMethod = sent.method;
      voice = ok;
      if (args.sender.mode === 'live' && sent.messageId !== undefined && sent.method !== 'dry-run') {
        receipts.voice = { messageId: sent.messageId, sentAt: now().toISOString(), method: sent.method };
      }
    } catch (e) {
      errors.push(`voice: ${errText(e)}`);
    }
  }

  return {
    status: overallStatus(text, voice, args.sender.mode),
    ...(receipts.text || receipts.voice ? { receipts } : {}),
    channels: { text, voice },
    voiceMethod,
    audioRef: audio?.key,
    voice: audio?.voice,
    placeholderAudio: audio?.placeholder,
    transcriptHi,
    errors,
  };
}
