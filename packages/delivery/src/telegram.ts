/**
 * Minimal Telegram Bot API client (sendMessage, sendVoice, sendAudio, getUpdates). Plain text
 * only (no parse mode), so user-visible text never needs Markdown escaping. The token is part of
 * the URL path, so it is never logged: errors carry only the method name and status.
 */

export type FetchLike = (url: string, init: { method: string; headers?: Record<string, string>; body?: string | FormData; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export class TelegramError extends Error {
  constructor(
    readonly method: string,
    readonly status: number,
    readonly description: string,
    readonly retryAfterSec?: number,
    /** The request hit the client deadline: Telegram may still have delivered it. */
    readonly timedOut = false,
  ) {
    super(`telegram ${method} failed (${status}): ${description}`);
    this.name = 'TelegramError';
  }
  /**
   * 429, 5xx and connection errors are worth retrying; 400/401/403 (bad request, bad token, bot
   * blocked) are not. A timeout is not retried at once: the message may have arrived, and a
   * second send would duplicate it.
   */
  get retryable(): boolean {
    return this.status === 429 || this.status >= 500 || (this.status === 0 && !this.timedOut);
  }
}

export const TELEGRAM_TEXT_LIMIT = 4096;
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MIN_INTERVAL_MS = 1_100; // Telegram allows about one message per second per chat
/** Longest hold accepted here; Telegram's documented default is 0 (short polling). */
export const MAX_LONG_POLL_SEC = 50;
const LONG_POLL_GRACE_SEC = 10;

export interface TelegramClientOptions {
  token: string;
  fetch?: FetchLike;
  baseUrl?: string;
  timeoutMs?: number;
  minIntervalMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

interface ApiResponse {
  ok: boolean;
  result?: unknown;
  description?: string;
  parameters?: { retry_after?: number };
}

const BOT_TOKEN_SHAPE = /^\d+:[A-Za-z0-9_-]{20,}$/;

/** True when the string has the shape @BotFather issues (`<bot id>:<secret>`). Says nothing about validity. */
export function looksLikeBotToken(token: string): boolean {
  return BOT_TOKEN_SHAPE.test(token);
}

export function createTelegramClient(opts: TelegramClientOptions) {
  if (!looksLikeBotToken(opts.token)) throw new Error('TELEGRAM_BOT_TOKEN does not look like a bot token');
  const doFetch = opts.fetch ?? (globalThis.fetch as unknown as FetchLike);
  const base = `${opts.baseUrl ?? 'https://api.telegram.org'}/bot${opts.token}`;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? Date.now;
  const minInterval = opts.minIntervalMs ?? DEFAULT_MIN_INTERVAL_MS;
  let lastSendAt = Number.NEGATIVE_INFINITY;
  /** Error text from fetch or the API never carries the token, even if it quotes the request URL. */
  const redact = (text: string) => text.split(opts.token).join('<redacted>');

  async function call(method: string, body: string | FormData, json: boolean, timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS): Promise<unknown> {
    const wait = lastSendAt + minInterval - now();
    if (wait > 0) await sleep(wait);
    lastSendAt = now();
    let res;
    try {
      res = await doFetch(`${base}/${method}`, {
        method: 'POST',
        headers: json ? { 'content-type': 'application/json' } : undefined,
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'TimeoutError') throw new TelegramError(method, 0, `request timed out after ${timeoutMs / 1000} s`, undefined, true);
      throw new TelegramError(method, 0, redact(err instanceof Error ? err.message : 'network error'));
    }
    const payload = (await res.json().catch(() => ({}))) as ApiResponse;
    if (!res.ok || !payload.ok) throw new TelegramError(method, res.status, redact(payload.description ?? 'unknown error'), payload.parameters?.retry_after);
    return payload.result;
  }

  const audioForm = (field: 'voice' | 'audio', chatId: string, audio: Uint8Array, mime: string, filename: string, caption: string) => {
    const form = new FormData();
    form.append('chat_id', chatId);
    form.append('caption', caption.slice(0, 1024));
    // Copied into a fresh ArrayBuffer: a Blob part may not be backed by a SharedArrayBuffer.
    form.append(field, new Blob([Uint8Array.from(audio)], { type: mime }), filename);
    return form;
  };

  return {
    sendText: (chatId: string, text: string) =>
      call('sendMessage', JSON.stringify({ chat_id: chatId, text: text.slice(0, TELEGRAM_TEXT_LIMIT), disable_web_page_preview: true }), true),
    /** Voice note (shown as a playable voice message). Telegram accepts OGG/Opus, MP3 or M4A. */
    sendVoice: (chatId: string, audio: Uint8Array, mime: 'audio/mpeg' | 'audio/ogg', caption: string) =>
      call('sendVoice', audioForm('voice', chatId, audio, mime, mime === 'audio/ogg' ? 'alert.ogg' : 'alert.mp3', caption), false),
    /** Plain audio file, the fallback when a voice note is rejected. */
    sendAudio: (chatId: string, audio: Uint8Array, caption: string) => call('sendAudio', audioForm('audio', chatId, audio, 'audio/mpeg', 'alert.mp3', caption), false),
    /**
     * Long polling: Telegram holds the request open for up to `timeoutSec` seconds until an update
     * arrives (no public webhook URL needed). The request deadline is stretched to cover the hold.
     */
    getUpdates: async (offset?: number, timeoutSec = 0) => {
      if (!Number.isInteger(timeoutSec) || timeoutSec < 0 || timeoutSec > MAX_LONG_POLL_SEC) {
        throw new RangeError(`getUpdates timeout must be a whole number of seconds from 0 to ${MAX_LONG_POLL_SEC}`);
      }
      const base = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
      const deadline = timeoutSec > 0 ? Math.max(base, (timeoutSec + LONG_POLL_GRACE_SEC) * 1000) : base;
      return call('getUpdates', JSON.stringify({ offset, timeout: timeoutSec, allowed_updates: ['message'] }), true, deadline) as Promise<TelegramUpdate[]>;
    },
  };
}

export type TelegramClient = ReturnType<typeof createTelegramClient>;

/** The `message_id` of a Bot API send result, when it is a positive whole number; otherwise undefined. */
export function messageIdOf(result: unknown): number | undefined {
  const id = (result as { message_id?: unknown } | null | undefined)?.message_id;
  return typeof id === 'number' && Number.isInteger(id) && id > 0 ? id : undefined;
}

export interface TelegramUpdate {
  update_id: number;
  /** `date` is the Unix time (seconds) the message was sent. */
  message?: { chat: { id: number; type: string }; text?: string; date?: number; from?: { first_name?: string } };
}

/**
 * Private chats that sent the bot any message, in first-seen order. Groups and channels are left
 * out: alerts go to one farmer's own chat.
 */
export function privateChatIds(updates: readonly TelegramUpdate[]): string[] {
  return [...new Set(updates.filter((u) => u.message?.chat.type === 'private').map((u) => String(u.message!.chat.id)))];
}

/**
 * Long-polls up to `polls` times until a private chat has messaged the bot. Updates are not
 * acknowledged (no offset), so running it again shows the same chats. A transient failure
 * (network, 429, 5xx) uses up that poll and the wait goes on; a permanent one (bad token,
 * webhook set) is thrown at once.
 */
export async function waitForChatIds(tg: Pick<TelegramClient, 'getUpdates'>, opts: { polls: number; timeoutSec: number }): Promise<string[]> {
  let lastError: TelegramError | undefined;
  for (let i = 0; i < opts.polls; i += 1) {
    try {
      const ids = privateChatIds(await tg.getUpdates(undefined, opts.timeoutSec));
      if (ids.length > 0) return ids;
    } catch (err) {
      // Reading updates is safe to repeat, so a timed-out poll is retried too (sends are not).
      if (!(err instanceof TelegramError) || !(err.retryable || err.timedOut)) throw err;
      lastError = err;
    }
  }
  if (lastError) throw lastError;
  return [];
}
