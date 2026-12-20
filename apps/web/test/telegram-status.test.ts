import { describe, expect, it } from 'vitest';
import { telegramStatus } from '../src/lib/telegram-status';
import { alert } from './fixtures';

const TEXT = { messageId: 4, sentAt: '2026-12-19T15:35:02.000Z' }; // 9:05 PM IST
const VOICE = { messageId: 5, sentAt: '2026-12-19T15:36:00.000Z', method: 'voice-mp3' };

describe('Telegram status per alert', () => {
  it('says the alert was sent to Telegram, with the send time from the stored receipt', () => {
    expect(telegramStatus(alert({ delivery: 'delivered', receipts: { text: TEXT, voice: VOICE } }))).toEqual({
      tone: 'ok',
      label: 'Sent to Telegram · 9:05 PM',
    });
  });

  it('never calls a dry run delivered or sent, even if a receipt is somehow present', () => {
    expect(telegramStatus(alert({ delivery: 'dry-run' }))).toEqual({ tone: 'dry-run', label: 'Dry run: not sent' });
    expect(telegramStatus(alert({ delivery: 'dry-run', receipts: { text: TEXT } })).label).toBe('Dry run: not sent');
  });

  it('names the channel that went out when delivery was partial', () => {
    expect(telegramStatus(alert({ delivery: 'partial', receipts: { text: TEXT } }))).toEqual({
      tone: 'warn',
      label: 'Text sent to Telegram · 9:05 PM; voice not sent',
    });
    expect(telegramStatus(alert({ delivery: 'partial', receipts: { voice: VOICE } })).label).toBe('Voice sent to Telegram · 9:06 PM; text not sent');
    expect(telegramStatus(alert({ delivery: 'partial' })).label).toBe('Partly sent to Telegram');
  });

  it('shows failures and pending sends plainly', () => {
    expect(telegramStatus(alert({ delivery: 'failed' }))).toEqual({ tone: 'bad', label: 'Not sent: delivery failed' });
    expect(telegramStatus(alert({ delivery: 'pending' }))).toEqual({ tone: 'muted', label: 'Pending' });
  });

  it('gives the stored reason for a failed or missing channel', () => {
    expect(telegramStatus(alert({ delivery: 'failed', failures: { text: 'blocked', voice: 'blocked' } })).label).toBe('Not sent: the chat blocked the bot');
    expect(telegramStatus(alert({ delivery: 'failed', failures: { text: 'unauthorized', voice: 'unauthorized' } })).label).toBe('Not sent: bot token rejected');
    expect(telegramStatus(alert({ delivery: 'failed', failures: { text: 'timeout', voice: 'timeout' } })).label).toBe('Not sent: Telegram did not answer in time');
    expect(telegramStatus(alert({ delivery: 'partial', receipts: { text: TEXT }, failures: { voice: 'rejected' } })).label).toBe(
      'Text sent to Telegram · 9:05 PM; voice not sent (Telegram refused the message)',
    );
  });

  it('still labels an older delivered alert that has no stored receipt, without inventing a time', () => {
    expect(telegramStatus(alert({ delivery: 'delivered' }))).toEqual({ tone: 'ok', label: 'Sent to Telegram' });
  });
});
