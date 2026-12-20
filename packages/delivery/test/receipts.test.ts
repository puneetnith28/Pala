import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createAudioCache, createDryRunSender, createPlaceholderSynthesizer, createTelegramClient, createTelegramSender, deliverOnce, messageIdOf } from '../src';
import { errorReply, okReply, startFakeTelegram } from './fake-telegram';

/** Delivery proof: the Bot API message ids and send times are kept; tokens and chat ids are not. */

const TOKEN = '123456:ABCdefGHIjklMNOpqrSTUvwxYZ_0123';
const message = { headlineHi: 'पाला', bodyHi: 'आज रात पाला संभव है।', headlineEn: 'Frost', bodyEn: 'Frost is possible tonight.', sources: ['ICAR'] };
const SENT_AT = new Date('2026-12-20T04:30:00.000Z');
const cache = () => createAudioCache(mkdtempSync(join(tmpdir(), 'pala-rcpt-')));

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

describe('telegram delivery receipts', () => {
  it('reads a message id only from a well-formed Bot API result', () => {
    expect(messageIdOf({ message_id: 7, chat: { id: 42 } })).toBe(7);
    expect(messageIdOf({ message_id: 0 })).toBeUndefined();
    expect(messageIdOf({ message_id: '7' })).toBeUndefined();
    expect(messageIdOf(undefined)).toBeUndefined();
    expect(messageIdOf(true)).toBeUndefined();
  });

  it('keeps the message id and send time of the text and the voice note, and nothing about the chat', async () => {
    let id = 100;
    const tg = await startFakeTelegram(() => okReply({ message_id: ++id, chat: { id: 987654321 } }));
    close = tg.close;
    const sender = createTelegramSender(createTelegramClient({ token: TOKEN, baseUrl: tg.url, minIntervalMs: 0 }), '987654321');
    const r = await deliverOnce({ message, sender, synth: createPlaceholderSynthesizer(), cache: cache(), now: () => SENT_AT });
    expect(r.status).toBe('delivered');
    expect(r.receipts).toEqual({
      text: { messageId: 101, sentAt: SENT_AT.toISOString() },
      voice: { messageId: 102, sentAt: SENT_AT.toISOString(), method: 'voice-mp3' },
    });
    const stored = JSON.stringify(r);
    expect(stored).not.toContain('987654321');
    expect(stored).not.toContain(TOKEN);
  });

  it('records the id of the call that finally carried the voice note (audio-file fallback)', async () => {
    let id = 0;
    const tg = await startFakeTelegram((call) => (call.method === 'sendVoice' ? errorReply(400, 'Bad Request: wrong file type') : okReply({ message_id: ++id })));
    close = tg.close;
    const client = createTelegramClient({ token: TOKEN, baseUrl: tg.url, minIntervalMs: 0 });
    const sender = { ...createTelegramSender(client, '42'), sendVoice: (mp3: Uint8Array, caption: string) => createTelegramSender(client, '42', { canConvert: () => false }).sendVoice(mp3, caption) };
    const r = await deliverOnce({ message, sender, synth: createPlaceholderSynthesizer(), cache: cache(), now: () => SENT_AT });
    expect(r.receipts?.voice).toEqual({ messageId: 2, sentAt: SENT_AT.toISOString(), method: 'audio-mp3' });
  });

  it('keeps no receipt for a channel that failed', async () => {
    const tg = await startFakeTelegram((call) => (call.method === 'sendMessage' ? okReply({ message_id: 5 }) : errorReply(403, 'Forbidden: bot was blocked by the user')));
    close = tg.close;
    const sender = createTelegramSender(createTelegramClient({ token: TOKEN, baseUrl: tg.url, minIntervalMs: 0 }), '42');
    const r = await deliverOnce({ message, sender, synth: createPlaceholderSynthesizer(), cache: cache(), now: () => SENT_AT, retry: { sleep: async () => undefined } });
    expect(r.status).toBe('partial');
    expect(r.receipts).toEqual({ text: { messageId: 5, sentAt: SENT_AT.toISOString() } });
  });

  it('stores no receipts for a dry run', async () => {
    const r = await deliverOnce({ message, sender: createDryRunSender(), synth: createPlaceholderSynthesizer(), cache: cache(), now: () => SENT_AT });
    expect(r.status).toBe('dry-run');
    expect(r.receipts).toBeUndefined();
  });
});
