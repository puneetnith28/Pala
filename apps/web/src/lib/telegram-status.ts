import type { Alert } from './api';
import { istClock } from './time';

export type TelegramTone = 'ok' | 'warn' | 'bad' | 'dry-run' | 'muted';
export interface TelegramStatus {
  tone: TelegramTone;
  label: string;
}

/** Plain reasons for a failed channel, from the alert's stored failure kind. */
const REASON: Record<string, string> = {
  'rate-limited': 'Telegram rate limit',
  timeout: 'Telegram did not answer in time',
  network: 'network error',
  server: 'Telegram server error',
  unauthorized: 'bot token rejected',
  blocked: 'the chat blocked the bot',
  rejected: 'Telegram refused the message',
  speech: 'voice note could not be made',
};
const reason = (kind: string | undefined) => (kind && REASON[kind]) || 'delivery failed';

const why = (kind: string | undefined) => (kind ? ` (${reason(kind)})` : '');
const at = (receipt: { sentAt: string } | undefined) => (receipt ? ` · ${istClock(receipt.sentAt)}` : '');

/**
 * The per-alert Telegram status line, from what the alert itself recorded. A dry run is always
 * "not sent"; a send time is shown only when Telegram returned a message id for it.
 */
export function telegramStatus(alert: Pick<Alert, 'delivery' | 'receipts' | 'failures'>): TelegramStatus {
  const { text, voice } = alert.receipts ?? {};
  const failures = alert.failures ?? {};
  switch (alert.delivery) {
    case 'dry-run':
      return { tone: 'dry-run', label: 'Dry run: not sent' };
    case 'delivered':
      return { tone: 'ok', label: `Sent to Telegram${at(text ?? voice)}` };
    case 'partial':
      if (text) return { tone: 'warn', label: `Text sent to Telegram${at(text)}; voice not sent${why(failures.voice)}` };
      if (voice) return { tone: 'warn', label: `Voice sent to Telegram${at(voice)}; text not sent${why(failures.text)}` };
      return { tone: 'warn', label: 'Partly sent to Telegram' };
    case 'failed':
      return { tone: 'bad', label: `Not sent: ${reason(failures.text ?? failures.voice)}` };
    default:
      return { tone: 'muted', label: 'Pending' };
  }
}
