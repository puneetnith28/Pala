import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createAudioCache, createPlaceholderSynthesizer, createTelegramClient, createTelegramSender, deliverOnce, failureKind, MAX_RATE_LIMIT_WAIT_MS, TelegramError, waitForChatIds } from '../src';
import { errorReply, okReply, startFakeTelegram, type Responder } from './fake-telegram';

/**
 * Real-world Telegram failures, end to end: deliverOnce -> Telegram sender -> HTTP client -> a
 * fake Bot API. Each case checks the stored outcome, that the number of calls is bounded, and
 * that no error text carries the token.
 */

const TOKEN = '123456:ABCdefGHIjklMNOpqrSTUvwxYZ_0123';
const MESSAGE = { headlineHi: 'आज रात पाला पड़ सकता है', bodyHi: 'हल्की सिंचाई करें।', headlineEn: 'Frost likely tonight', bodyEn: 'Give light irrigation.', sources: [] };

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

async function deliverAgainst(respond: Responder, client: { timeoutMs?: number } = {}) {
  const tg = await startFakeTelegram(respond);
  close = tg.close;
  const sleeps: number[] = [];
  const telegram = createTelegramClient({ token: TOKEN, baseUrl: tg.url, minIntervalMs: 0, ...client });
  const result = await deliverOnce({
    message: MESSAGE,
    sender: createTelegramSender(telegram, '42', { canConvert: () => false }),
    synth: createPlaceholderSynthesizer(),
    cache: createAudioCache(mkdtempSync(join(tmpdir(), 'pala-failmodes-'))),
    retry: { baseDelayMs: 5, sleep: async (ms) => void sleeps.push(ms) },
    now: () => new Date('2026-12-20T15:35:00Z'),
  });
  const methods = tg.calls.map((c) => c.method);
  expect(JSON.stringify(result)).not.toContain(TOKEN);
  expect(JSON.stringify(result)).not.toContain(TOKEN.split(':')[1]!);
  return { result, methods, sleeps };
}

const tooMany = (retryAfterSec: number) => ({ status: 429, body: { ok: false, error_code: 429, description: `Too Many Requests: retry after ${retryAfterSec}`, parameters: { retry_after: retryAfterSec } } });

describe('Telegram rate limits (429)', () => {
  it('waits the retry_after Telegram asked for, retries once, and delivers', async () => {
    let first = true;
    const { result, methods, sleeps } = await deliverAgainst((call) => {
      if (call.method === 'sendMessage' && first) {
        first = false;
        return tooMany(3);
      }
      return okReply({ message_id: 7 });
    });
    expect(result).toMatchObject({ status: 'delivered', channels: { text: 'sent', voice: 'sent' } });
    expect(methods).toEqual(['sendMessage', 'sendMessage', 'sendVoice']);
    expect(sleeps).toEqual([3_000]);
    expect(result.failures).toBeUndefined();
  });

  it('gives up after one retry when Telegram rate-limits twice, and records why', async () => {
    const { result, methods, sleeps } = await deliverAgainst(() => tooMany(2));
    expect(result).toMatchObject({ status: 'failed', channels: { text: 'failed', voice: 'failed' }, failures: { text: 'rate-limited', voice: 'rate-limited' } });
    // One retry per channel, never a loop.
    expect(methods).toEqual(['sendMessage', 'sendMessage', 'sendVoice', 'sendVoice']);
    expect(sleeps).toEqual([2_000, 2_000]);
    expect(result.errors[0]).toMatch(/^text: telegram sendMessage failed \(429\)/);
  });

  it('does not wait longer than the bound: a long retry_after is left to the next run', async () => {
    const { result, methods, sleeps } = await deliverAgainst((call) => (call.method === 'sendMessage' ? tooMany(60) : okReply({ message_id: 8 })));
    expect(MAX_RATE_LIMIT_WAIT_MS).toBe(10_000);
    expect(methods).toEqual(['sendMessage', 'sendVoice']);
    expect(sleeps).toEqual([]);
    expect(result).toMatchObject({ status: 'partial', channels: { text: 'failed', voice: 'sent' }, failures: { text: 'rate-limited' } });
  });
});

describe('voice note rejected', () => {
  it('still sends the text, and records the alert as partial with the reason', async () => {
    const { result, methods } = await deliverAgainst((call) =>
      call.method === 'sendMessage' ? okReply({ message_id: 11 }) : errorReply(400, 'Bad Request: wrong file type'),
    );
    // The existing fallback is tried (plain audio file; ffmpeg is unavailable here), then given up.
    expect(methods).toEqual(['sendMessage', 'sendVoice', 'sendAudio']);
    expect(result).toMatchObject({ status: 'partial', channels: { text: 'sent', voice: 'failed' }, failures: { voice: 'rejected' } });
    expect(result.receipts).toEqual({ text: { messageId: 11, sentAt: '2026-12-20T15:35:00.000Z' } });
    expect(result.errors).toEqual(['voice: telegram sendAudio failed (400): Bad Request: wrong file type']);
  });
});

describe('invalid token or blocked chat (401, 403)', () => {
  it('records a blocked chat as failed, never retries it, and does not try the voice note', async () => {
    const { result, methods, sleeps } = await deliverAgainst(() => errorReply(403, 'Forbidden: bot was blocked by the user'));
    expect(methods).toEqual(['sendMessage']);
    expect(sleeps).toEqual([]);
    expect(result).toMatchObject({ status: 'failed', channels: { text: 'failed', voice: 'failed' }, failures: { text: 'blocked', voice: 'blocked' } });
    expect(result.errors).toEqual(['text: telegram sendMessage failed (403): Forbidden: bot was blocked by the user', 'voice: not sent: the text was refused (403)']);
  });

  it('records a rejected token as unauthorized, with one call only', async () => {
    const { result, methods } = await deliverAgainst(() => errorReply(401, 'Unauthorized'));
    expect(methods).toEqual(['sendMessage']);
    expect(result).toMatchObject({ status: 'failed', failures: { text: 'unauthorized', voice: 'unauthorized' } });
  });
});

describe('network timeouts', () => {
  it('records a timeout as failed without retrying a send that may have arrived', async () => {
    const { result, methods, sleeps } = await deliverAgainst(() => ({ ...okReply(), delayMs: 400 }), { timeoutMs: 60 });
    expect(methods).toEqual(['sendMessage', 'sendVoice']);
    expect(sleeps).toEqual([]);
    expect(result).toMatchObject({ status: 'failed', failures: { text: 'timeout', voice: 'timeout' } });
    expect(result.errors[0]).toBe('text: telegram sendMessage failed (0): request timed out after 0.06 s');
  });

  it('still retries a timed-out poll for the chat id, which is safe to repeat', async () => {
    let calls = 0;
    const ids = await waitForChatIds(
      {
        getUpdates: async () => {
          if (++calls === 1) throw new TelegramError('getUpdates', 0, 'request timed out after 15 s', undefined, true);
          return [{ update_id: 1, message: { chat: { id: 99, type: 'private' } } }];
        },
      },
      { polls: 3, timeoutSec: 0 },
    );
    expect(ids).toEqual(['99']);
    expect(calls).toBe(2);
  });
});

describe('errors never carry the token', () => {
  it('scrubs the token from a network error that quotes the request URL', async () => {
    const client = createTelegramClient({
      token: TOKEN,
      minIntervalMs: 0,
      fetch: async (url) => {
        throw new Error(`connect ECONNREFUSED while requesting ${url}`);
      },
    });
    const err = (await client.sendText('42', 'x').catch((e: unknown) => e)) as TelegramError;
    expect(err).toBeInstanceOf(TelegramError);
    expect(err.message).not.toContain(TOKEN);
    expect(err.message).not.toContain(TOKEN.split(':')[1]!);
    expect(err.message).toContain('/bot<redacted>/sendMessage');
    expect(failureKind(err)).toBe('network');
  });
});

describe('failureKind', () => {
  it('classifies each failure the way the dashboard and recovery need it', () => {
    expect(failureKind(new TelegramError('sendMessage', 429, 'x', 5))).toBe('rate-limited');
    expect(failureKind(new TelegramError('sendMessage', 401, 'x'))).toBe('unauthorized');
    expect(failureKind(new TelegramError('sendMessage', 403, 'x'))).toBe('blocked');
    expect(failureKind(new TelegramError('sendVoice', 400, 'x'))).toBe('rejected');
    expect(failureKind(new TelegramError('sendMessage', 502, 'x'))).toBe('server');
    expect(failureKind(new TelegramError('sendMessage', 0, 'x', undefined, true))).toBe('timeout');
    expect(failureKind(new TelegramError('sendMessage', 0, 'x'))).toBe('network');
    expect(failureKind(new Error('Polly throttled'))).toBe('other');
  });
});
