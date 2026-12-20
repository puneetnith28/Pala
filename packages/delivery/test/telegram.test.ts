import { describe, expect, it } from 'vitest';
import { type FetchLike, TELEGRAM_TEXT_LIMIT, TelegramError, createTelegramClient, looksLikeBotToken, startChatIds } from '../src/telegram';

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

  it('finds chat ids that sent /start', () => {
    expect(startChatIds([
      { update_id: 1, message: { chat: { id: 42, type: 'private' }, text: '/start' } },
      { update_id: 2, message: { chat: { id: 42, type: 'private' }, text: '/start again' } },
      { update_id: 3, message: { chat: { id: 7, type: 'private' }, text: 'hello' } },
    ])).toEqual(['42']);
  });
});
