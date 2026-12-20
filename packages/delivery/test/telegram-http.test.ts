import { afterEach, describe, expect, it } from 'vitest';
import { createTelegramSender } from '../src/deliver';
import { TelegramError, createTelegramClient, waitForChatIds } from '../src/telegram';
import { sendTestMessage, sendTestVoice, testMessageText } from '../src/test-message';
import { sendVoiceNote } from '../src/voice';
import { errorReply, okReply, startFakeTelegram } from './fake-telegram';

/** Contract tests against a fake Bot API over real HTTP: requests, fallbacks and errors as Telegram would see them. */

const TOKEN = '123456:ABCdefGHIjklMNOpqrSTUvwxYZ_0123';
const MP3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0]);
const AT = new Date('2026-12-20T14:05:00Z');

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

async function fake(...args: Parameters<typeof startFakeTelegram>) {
  const server = await startFakeTelegram(...args);
  close = server.close;
  return { ...server, client: createTelegramClient({ token: TOKEN, baseUrl: server.url, minIntervalMs: 0 }) };
}

describe('telegram client over HTTP', () => {
  it('puts the token only in the URL path and sends plain JSON text to the chat', async () => {
    const tg = await fake();
    await tg.client.sendText('42', 'नमस्ते');
    expect(tg.calls[0]).toMatchObject({ method: 'sendMessage', path: `/bot${TOKEN}/sendMessage`, json: { chat_id: '42', text: 'नमस्ते' } });
    expect(tg.calls[0]!.raw).not.toContain(TOKEN);
  });

  it('turns an API refusal into a typed error that never contains the token', async () => {
    const tg = await fake(() => errorReply(403, 'Forbidden: bot was blocked by the user'));
    const err = await tg.client.sendText('42', 'x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TelegramError);
    expect(err).toMatchObject({ method: 'sendMessage', status: 403, retryable: false });
    expect(String((err as Error).message)).not.toContain(TOKEN);
  });

  it('reports a network failure without the token in the error', async () => {
    const tg = await fake();
    await tg.close();
    close = undefined;
    const err = await tg.client.sendText('42', 'x').catch((e: unknown) => e);
    expect(err).toMatchObject({ method: 'sendMessage', status: 0, retryable: true });
    expect(String((err as Error).message)).not.toContain(TOKEN);
    expect(String((err as Error).message)).not.toContain(TOKEN.split(':')[1]!);
  });

  it('keeps a long poll open past the normal request deadline', async () => {
    const server = await startFakeTelegram(() => ({ ...okReply([{ update_id: 1, message: { chat: { id: 42, type: 'private' }, text: 'hi' } }]), delayMs: 600 }));
    close = server.close;
    const client = createTelegramClient({ token: TOKEN, baseUrl: server.url, minIntervalMs: 0, timeoutMs: 100 });
    await expect(waitForChatIds(client, { polls: 1, timeoutSec: 1 })).resolves.toEqual(['42']);
    expect(server.calls[0]!.json).toMatchObject({ timeout: 1 });
    // The same slow answer without a long poll hits the normal deadline and fails as a network error.
    await expect(client.getUpdates()).rejects.toMatchObject({ method: 'getUpdates', status: 0 });
  });
});

describe('voice note fallbacks over HTTP', () => {
  it('sends the MP3 as a voice note with its caption when Telegram accepts it', async () => {
    const tg = await fake();
    await expect(sendVoiceNote(tg.client, '42', MP3, 'चेतावनी', { canConvert: () => false })).resolves.toMatchObject({ method: 'voice-mp3' });
    expect(tg.calls.map((c) => c.method)).toEqual(['sendVoice']);
    expect(tg.calls[0]!.contentType).toMatch(/multipart\/form-data/);
    expect(tg.calls[0]!.raw).toMatch(/name="voice"; filename="alert\.mp3"/);
    expect(tg.calls[0]!.raw).toContain('name="caption"');
  });

  it('converts to OGG/Opus and retries the voice note when the MP3 is refused', async () => {
    const tg = await fake((call, i) => (call.method === 'sendVoice' && i === 0 ? errorReply(400, 'Bad Request: wrong file type') : okReply()));
    const method = await sendVoiceNote(tg.client, '42', MP3, 'चेतावनी', { canConvert: () => true, convert: async () => new Uint8Array([0x4f, 0x67, 0x67, 0x53]) });
    expect(method).toMatchObject({ method: 'voice-ogg' });
    expect(tg.calls.map((c) => c.method)).toEqual(['sendVoice', 'sendVoice']);
    expect(tg.calls[1]!.raw).toMatch(/filename="alert\.ogg"/);
  });

  it('falls back to a plain audio file when the voice note is refused and ffmpeg is unavailable', async () => {
    const tg = await fake((call) => (call.method === 'sendVoice' ? errorReply(400, 'Bad Request: wrong file type') : okReply()));
    await expect(sendVoiceNote(tg.client, '42', MP3, 'चेतावनी', { canConvert: () => false })).resolves.toMatchObject({ method: 'audio-mp3' });
    expect(tg.calls.map((c) => c.method)).toEqual(['sendVoice', 'sendAudio']);
    expect(tg.calls[1]!.raw).toMatch(/name="audio"; filename="alert\.mp3"/);
  });

  it('does not treat a rate limit as a format problem: no fallback, the error is left to the retry handler', async () => {
    const tg = await fake(() => errorReply(429, 'Too Many Requests: retry after 3'));
    await expect(sendVoiceNote(tg.client, '42', MP3, 'x', { canConvert: () => true })).rejects.toMatchObject({ status: 429, retryable: true });
    expect(tg.calls.map((c) => c.method)).toEqual(['sendVoice']);
  });
});

describe('setup test message over HTTP', () => {
  it('delivers the labelled test text and voice note to the configured chat', async () => {
    const tg = await fake();
    const sender = createTelegramSender(tg.client, '42');
    await sendTestMessage(sender, AT);
    await sendTestVoice(sender, MP3, AT);
    expect(tg.calls.map((c) => c.method)).toEqual(['sendMessage', 'sendVoice']);
    expect(tg.calls[0]!.json).toMatchObject({ chat_id: '42', text: testMessageText(AT) });
  });
});
