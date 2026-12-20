import type { AudioCache } from './audio-cache';
import { type CachedSpeech, synthesizeCached } from './audio-cache';
import type { SpeechSynthesizer } from './polly';
import { buildSpeech } from './speech';
import { type TelegramClient, messageIdOf } from './telegram';
import { type VoiceDeliveryOptions, type VoiceMethod, sendVoiceNote } from './voice';
import type { DeliveryFailureKind, DeliveryFailures } from '@pala/core';
import { type RetryOptions, failureKind, withRetry } from './retry';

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
  /** Why each failed channel failed; absent when nothing failed. */
  failures?: DeliveryFailures;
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

/** 401 or 403 on the text means the token or the chat is unusable: the voice note is not tried. */
const REFUSED_CHAT: readonly DeliveryFailureKind[] = ['unauthorized', 'blocked'];

interface DeliverArgs {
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
}

interface ChannelOutcome {
  status: ChannelStatus;
  receipt?: ChannelReceipt;
  failure?: DeliveryFailureKind;
  error?: string;
}

async function sendTextChannel(args: DeliverArgs, now: () => Date): Promise<ChannelOutcome> {
  try {
    const sent = await withRetry(() => args.sender.sendText(composeText(args.message)), args.retry);
    if (args.sender.mode === 'dry-run') return { status: 'dry-run' };
    const receipt = sent && sent.messageId !== undefined ? { messageId: sent.messageId, sentAt: now().toISOString() } : undefined;
    return { status: 'sent', receipt };
  } catch (e) {
    return { status: 'failed', failure: failureKind(e), error: `text: ${errText(e)}` };
  }
}

async function sendVoiceChannel(args: DeliverArgs, transcriptHi: string, now: () => Date): Promise<ChannelOutcome & { audio?: CachedSpeech; method?: VoiceMethod | 'dry-run' }> {
  let audio: CachedSpeech;
  try {
    audio = await withRetry(() => synthesizeCached(args.synth, args.cache, transcriptHi, args.expectedVoice ?? { voice: 'Kajal', engine: 'neural' }), args.retry);
  } catch (e) {
    return { status: 'failed', failure: 'speech', error: `voice: ${errText(e)}` };
  }
  try {
    const sent = await withRetry(() => args.sender.sendVoice(audio.audio, args.message.headlineHi), args.retry);
    if (args.sender.mode === 'dry-run' || sent.method === 'dry-run') return { status: 'dry-run', audio, method: sent.method };
    const receipt = sent.messageId !== undefined ? { messageId: sent.messageId, sentAt: now().toISOString(), method: sent.method } : undefined;
    return { status: 'sent', audio, method: sent.method, receipt };
  } catch (e) {
    return { status: 'failed', audio, failure: failureKind(e), error: `voice: ${errText(e)}` };
  }
}

/**
 * One delivery attempt: text first, then the voice note. Transient errors are retried within
 * bounds (see withRetry); every failure is caught and reported per channel, never thrown, so a
 * delivery problem can never stop the prediction loop.
 */
export async function deliverOnce(args: DeliverArgs): Promise<DeliveryResult> {
  const now = args.now ?? (() => new Date());
  const want = args.channels ?? { text: true, voice: true };
  const transcriptHi = speechFor(args.message);
  const skipped: ChannelOutcome = { status: 'skipped' };

  const text = want.text ? await sendTextChannel(args, now) : skipped;
  const refused = text.failure && REFUSED_CHAT.includes(text.failure);
  const voice: Awaited<ReturnType<typeof sendVoiceChannel>> = !want.voice
    ? skipped
    : refused
      ? { status: 'failed', failure: text.failure, error: `voice: not sent: the text was refused (${text.failure === 'blocked' ? 403 : 401})` }
      : await sendVoiceChannel(args, transcriptHi, now);

  const receipts: DeliveryReceipts = { ...(text.receipt ? { text: text.receipt } : {}), ...(voice.receipt ? { voice: voice.receipt } : {}) };
  const failures: DeliveryFailures = { ...(text.failure ? { text: text.failure } : {}), ...(voice.failure ? { voice: voice.failure } : {}) };
  return {
    status: overallStatus(text.status, voice.status, args.sender.mode),
    ...(receipts.text || receipts.voice ? { receipts } : {}),
    ...(failures.text || failures.voice ? { failures } : {}),
    channels: { text: text.status, voice: voice.status },
    voiceMethod: voice.method,
    audioRef: voice.audio?.key,
    voice: voice.audio?.voice,
    placeholderAudio: voice.audio?.placeholder,
    transcriptHi,
    errors: [text.error, voice.error].filter((e): e is string => e !== undefined),
  };
}
