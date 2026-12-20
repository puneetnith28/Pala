import { describe, expect, it } from 'vitest';
import { type FetchLike, TELEGRAM_TEXT_LIMIT, TelegramError, createTelegramClient, looksLikeBotToken, privateChatIds, waitForChatIds } from '../src/telegram';

const TOKEN = '123456:ABCdefGHIjklMNOpqrSTUvwxYZ_0123';

function fakeFetch(responses: { status: number; body: unknown }[]) {
  const calls: { url: string; body: unknown }[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
    const r = responses[Math.min(calls.length - 1, responses.length - 1)]!;
    return { ok: r.status < 400, status: r.status, json: async () => r.body };
  };
  return { fetch, calls };
}

const noWait = { sleep: async () => undefined, minIntervalMs: 0 };

describe('telegram client', () => {
  it('sends plain text without a parse mode and truncates to the API limit', async () => {
    const f = fakeFetch([{ status: 200, body: { ok: true, result: { message_id: 1 } } }]);
    const tg = createTelegramClient({ token: TOKEN, fetch: f.fetch, ...noWait });
    await tg.sendText('42', 'पाला *tonight* _x_'.padEnd(5000, '.'));
    expect(f.calls[0]!.url).toMatch(/\/sendMessage$/);
    const body = f.calls[0]!.body as { text: string; parse_mode?: string };
    expect(body.parse_mode).toBeUndefined();
    expect(body.text.length).toBe(TELEGRAM_TEXT_LIMIT);
  });

  it('raises typed errors that know whether a retry can help, without leaking the token', async () => {
    const tg = createTelegramClient({ token: TOKEN, fetch: fakeFetch([{ status: 429, body: { ok: false, description: 'Too Many Requests', parameters: { retry_after: 3 } } }]).fetch, ...noWait });
    const err = await tg.sendText('42', 'x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TelegramError);
    expect((err as TelegramError).retryable).toBe(true);
    expect((err as TelegramError).retryAfterSec).toBe(3);
    expect(String(err)).not.toContain(TOKEN);
    const blocked = createTelegramClient({ token: TOKEN, fetch: fakeFetch([{ status: 403, body: { ok: false, description: 'Forbidden: bot was blocked by the user' } }]).fetch, ...noWait });
    expect(((await blocked.sendText('42', 'x').catch((e: unknown) => e)) as TelegramError).retryable).toBe(false);
  });

  it('maps network failures to a retryable error', async () => {
    const tg = createTelegramClient({ token: TOKEN, fetch: async () => { throw new Error('ECONNRESET'); }, ...noWait });
    expect(((await tg.sendText('42', 'x').catch((e: unknown) => e)) as TelegramError).retryable).toBe(true);
  });

  it('spaces messages to respect the rate limit', async () => {
    let clock = 0;
    const waits: number[] = [];
    const tg = createTelegramClient({
      token: TOKEN,
      fetch: fakeFetch([{ status: 200, body: { ok: true } }]).fetch,
      minIntervalMs: 1100,
      now: () => clock,
      sleep: async (ms) => { waits.push(ms); clock += ms; },
    });
    await tg.sendText('42', 'a');
    await tg.sendText('42', 'b');
    expect(waits).toEqual([1100]);
  });

  it('recognises the shape of a bot token without calling Telegram', () => {
    expect(looksLikeBotToken(TOKEN)).toBe(true);
    expect(looksLikeBotToken('')).toBe(false);
    expect(looksLikeBotToken('replace-with-your-token')).toBe(false);
    expect(looksLikeBotToken('123456:short')).toBe(false);
    expect(looksLikeBotToken(` ${TOKEN}`)).toBe(false);
  });

  it('rejects a malformed token early', () => {
    expect(() => createTelegramClient({ token: 'not-a-token' })).toThrow(/bot token/);
  });

  it('finds private chats that sent any message, in first-seen order, and ignores groups and updates without a message', () => {
    expect(privateChatIds([
      { update_id: 1, message: { chat: { id: 42, type: 'private' }, text: 'hello' } },
      { update_id: 2, message: { chat: { id: -100123, type: 'supergroup' }, text: '/start' } },
      { update_id: 3 },
      { update_id: 4, message: { chat: { id: 7, type: 'private' } } },
      { update_id: 5, message: { chat: { id: 42, type: 'private' }, text: 'again' } },
    ])).toEqual(['42', '7']);
  });

  it('long-polls getUpdates for message updates only', async () => {
    const f = fakeFetch([{ status: 200, body: { ok: true, result: [] } }]);
    const tg = createTelegramClient({ token: TOKEN, fetch: f.fetch, ...noWait });
    await tg.getUpdates(undefined, 30);
    expect(f.calls[0]!.url).toMatch(/\/getUpdates$/);
    expect(f.calls[0]!.body).toMatchObject({ timeout: 30, allowed_updates: ['message'] });
  });

  it('refuses a long-poll timeout outside what Telegram allows', async () => {
    const tg = createTelegramClient({ token: TOKEN, fetch: fakeFetch([{ status: 200, body: { ok: true, result: [] } }]).fetch, ...noWait });
    await expect(tg.getUpdates(undefined, -1)).rejects.toThrow(/timeout/);
    await expect(tg.getUpdates(undefined, 51)).rejects.toThrow(/timeout/);
  });

  it('keeps long-polling until someone messages the bot', async () => {
    const f = fakeFetch([
      { status: 200, body: { ok: true, result: [] } },
      { status: 200, body: { ok: true, result: [{ update_id: 9, message: { chat: { id: 42, type: 'private' }, text: 'hi' } }] } },
    ]);
    const tg = createTelegramClient({ token: TOKEN, fetch: f.fetch, ...noWait });
    await expect(waitForChatIds(tg, { polls: 3, timeoutSec: 25 })).resolves.toEqual(['42']);
    expect(f.calls).toHaveLength(2);
    expect(f.calls.every((c) => (c.body as { timeout: number }).timeout === 25)).toBe(true);
  });

  it('gives up after the last poll with no private message', async () => {
    const f = fakeFetch([{ status: 200, body: { ok: true, result: [] } }]);
    const tg = createTelegramClient({ token: TOKEN, fetch: f.fetch, ...noWait });
    await expect(waitForChatIds(tg, { polls: 2, timeoutSec: 1 })).resolves.toEqual([]);
    expect(f.calls).toHaveLength(2);
  });

  it('keeps waiting through a transient failure but stops at a permanent one', async () => {
    const flaky = fakeFetch([
      { status: 502, body: { ok: false, description: 'Bad Gateway' } },
      { status: 200, body: { ok: true, result: [{ update_id: 1, message: { chat: { id: 42, type: 'private' }, text: 'hi' } }] } },
    ]);
    await expect(waitForChatIds(createTelegramClient({ token: TOKEN, fetch: flaky.fetch, ...noWait }), { polls: 3, timeoutSec: 1 })).resolves.toEqual(['42']);

    const webhook = fakeFetch([{ status: 409, body: { ok: false, description: 'Conflict: can\'t use getUpdates method while webhook is active' } }]);
    await expect(waitForChatIds(createTelegramClient({ token: TOKEN, fetch: webhook.fetch, ...noWait }), { polls: 3, timeoutSec: 1 })).rejects.toMatchObject({ status: 409 });
    expect(webhook.calls).toHaveLength(1);

    const down = fakeFetch([{ status: 503, body: { ok: false, description: 'Service Unavailable' } }]);
    await expect(waitForChatIds(createTelegramClient({ token: TOKEN, fetch: down.fetch, ...noWait }), { polls: 2, timeoutSec: 1 })).rejects.toMatchObject({ status: 503 });
    expect(down.calls).toHaveLength(2);
  });
});
