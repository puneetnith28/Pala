import { afterEach, describe, expect, it } from 'vitest';
import { createTelegramClient } from '../src/telegram';
import { answerStartMessages, createStartResponder, isStartCommand, startReplyText } from '../src/start-reply';
import { errorReply, okReply, startFakeTelegram, type FakeCall } from './fake-telegram';

const TOKEN = '123456:ABCdefGHIjklMNOpqrSTUvwxYZ_0123';
const NOW_SEC = 1_798_000_000;

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

const update = (id: number, text: string, opts: { chatId?: number; type?: string; ageSec?: number } = {}) => ({
  update_id: id,
  message: { chat: { id: opts.chatId ?? 500 + id, type: opts.type ?? 'private' }, text, date: NOW_SEC - (opts.ageSec ?? 5), from: { first_name: 'Ram' } },
});

async function fakeWith(updates: unknown[], replyFails = false) {
  let served = false;
  const tg = await startFakeTelegram((call: FakeCall) => {
    if (call.method === 'getUpdates') {
      const batch = served ? [] : updates;
      served = true;
      return okReply(batch);
    }
    return replyFails ? errorReply(403, 'Forbidden: bot was blocked by the user') : okReply({ message_id: 9 });
  });
  close = tg.close;
  return { ...tg, client: createTelegramClient({ token: TOKEN, baseUrl: tg.url, minIntervalMs: 0 }) };
}

describe('/start reply text', () => {
  it('says what Pala is in Hindi and English, and where the alerts come from', () => {
    const simulated = startReplyText('simulated');
    expect(simulated).toMatch(/पाला/);
    expect(simulated).toContain('This is Pala, a frost alert for potato fields');
    expect(simulated).toContain('simulated data, not a real field sensor');
    expect(startReplyText('replay')).toContain("replayed past night's weather data, not a real field sensor");
    expect(startReplyText('live')).toContain('a real sensor in the field');
    expect(startReplyText('live')).not.toMatch(/simulated|replayed/);
    // Hindi first, then English, and short enough to read at a glance.
    expect(simulated.indexOf('नमस्ते')).toBeLessThan(simulated.indexOf('Hello'));
    expect(simulated.length).toBeLessThan(700);
  });

  it('recognises /start, with or without the bot name or a start parameter, and nothing else', () => {
    expect(isStartCommand('/start')).toBe(true);
    expect(isStartCommand('/start@PalaFrostBot')).toBe(true);
    expect(isStartCommand('/start hello')).toBe(true);
    expect(isStartCommand('/stop')).toBe(false);
    expect(isStartCommand('/starter')).toBe(false);
    expect(isStartCommand('start')).toBe(false);
    expect(isStartCommand(undefined)).toBe(false);
  });
});

describe('answering /start over the Bot API', () => {
  it('replies once to each private /start, ignores everything else, and acknowledges the updates', async () => {
    const tg = await fakeWith([
      update(1, '/start'),
      update(2, 'hello'),
      update(3, '/start', { type: 'group', chatId: -100 }),
      update(4, '/start', { ageSec: 3_600 }), // sent an hour ago, while the server was off
      update(5, '/start@PalaFrostBot', { chatId: 501 }), // same chat as update 1: one reply per chat
    ]);
    const result = await answerStartMessages(tg.client, { dataMode: 'simulated', timeoutSec: 0, now: () => NOW_SEC * 1000 });
    expect(result).toEqual({ nextOffset: 6, replied: 1, failed: 0 });
    const replies = tg.calls.filter((c) => c.method === 'sendMessage');
    expect(replies).toHaveLength(1);
    expect(replies[0]!.json).toMatchObject({ chat_id: '501', text: startReplyText('simulated') });
  });

  it('still moves past the updates when a reply fails, so it never loops on one message', async () => {
    const tg = await fakeWith([update(1, '/start')], true);
    const result = await answerStartMessages(tg.client, { dataMode: 'replay', timeoutSec: 0, now: () => NOW_SEC * 1000 });
    expect(result).toEqual({ nextOffset: 2, replied: 0, failed: 1 });
  });

  it('passes the offset on, so the next poll only sees new messages', async () => {
    const tg = await fakeWith([]);
    const result = await answerStartMessages(tg.client, { dataMode: 'live', offset: 42, timeoutSec: 0, now: () => NOW_SEC * 1000 });
    expect(result).toEqual({ nextOffset: 42, replied: 0, failed: 0 });
    expect(tg.calls[0]!.json).toMatchObject({ offset: 42, timeout: 0, allowed_updates: ['message'] });
  });
});

describe('start responder loop', () => {
  it('stops for good on a permanent error such as a webhook conflict, and logs no chat id or token', async () => {
    const tg = await startFakeTelegram(() => errorReply(409, 'Conflict: can\'t use getUpdates method while webhook is active'));
    close = tg.close;
    const lines: string[] = [];
    const log = { info: (m: string, f?: object) => void lines.push(`${m} ${JSON.stringify(f ?? {})}`), warn: (m: string, f?: object) => void lines.push(`${m} ${JSON.stringify(f ?? {})}`) };
    const responder = createStartResponder({ client: createTelegramClient({ token: TOKEN, baseUrl: tg.url, minIntervalMs: 0 }), dataMode: 'simulated', log, pollSec: 0, sleep: async () => undefined });
    responder.start();
    await responder.done();
    expect(tg.calls.map((c) => c.method)).toEqual(['getUpdates']);
    expect(lines.join('\n')).toMatch(/stopped/);
    expect(lines.join('\n')).not.toContain(TOKEN);
  });

  it('keeps polling through a transient error and answers the next /start', async () => {
    let n = 0;
    const tg = await startFakeTelegram((call) => {
      if (call.method === 'sendMessage') return okReply({ message_id: 3 });
      n++;
      if (n === 1) return errorReply(502, 'Bad Gateway');
      if (n === 2) return okReply([update(7, '/start')]);
      return errorReply(401, 'Unauthorized'); // ends the loop for the test
    });
    close = tg.close;
    const log = { info: () => undefined, warn: () => undefined };
    const responder = createStartResponder({
      client: createTelegramClient({ token: TOKEN, baseUrl: tg.url, minIntervalMs: 0 }),
      dataMode: 'simulated',
      log,
      pollSec: 0,
      sleep: async () => undefined,
      now: () => NOW_SEC * 1000,
    });
    responder.start();
    await responder.done();
    expect(tg.calls.map((c) => c.method)).toEqual(['getUpdates', 'getUpdates', 'sendMessage', 'getUpdates']);
    expect(tg.calls[3]!.json).toMatchObject({ offset: 8 });
  });
});
