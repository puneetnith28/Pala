import type { Alert } from './api';
import { istClock } from './time';

export type TelegramTone = 'ok' | 'warn' | 'bad' | 'dry-run' | 'muted';
export interface TelegramStatus {
  tone: TelegramTone;
  label: string;
}

const at = (receipt: { sentAt: string } | undefined) => (receipt ? ` · ${istClock(receipt.sentAt)}` : '');

/**
 * The per-alert Telegram status line, from what the alert itself recorded. A dry run is always
 * "not sent"; a send time is shown only when Telegram returned a message id for it.
 */
export function telegramStatus(alert: Pick<Alert, 'delivery' | 'receipts'>): TelegramStatus {
  const { text, voice } = alert.receipts ?? {};
  switch (alert.delivery) {
    case 'dry-run':
      return { tone: 'dry-run', label: 'Dry run: not sent' };
    case 'delivered':
      return { tone: 'ok', label: `Sent to Telegram${at(text ?? voice)}` };
    case 'partial':
      if (text) return { tone: 'warn', label: `Text sent to Telegram${at(text)}; voice not sent` };
      if (voice) return { tone: 'warn', label: `Voice sent to Telegram${at(voice)}; text not sent` };
      return { tone: 'warn', label: 'Partly sent to Telegram' };
    case 'failed':
      return { tone: 'bad', label: 'Not sent: delivery failed' };
    default:
      return { tone: 'muted', label: 'Pending' };
  }
}
