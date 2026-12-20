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
  ) {
    super(`telegram ${method} failed (${status}): ${description}`);
    this.name = 'TelegramError';
  }
  /** 429 and 5xx are worth retrying; 400/401/403 (bad chat, bad token, bot blocked) are not. */
  get retryable(): boolean {
    return this.status === 429 || this.status >= 500 || this.status === 0;
  }
}

export const TELEGRAM_TEXT_LIMIT = 4096;
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MIN_INTERVAL_MS = 1_100; // Telegram allows about one message per second per chat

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

  async function call(method: string, body: string | FormData, json: boolean): Promise<unknown> {
    const wait = lastSendAt + minInterval - now();
    if (wait > 0) await sleep(wait);
    lastSendAt = now();
    let res;
    try {
      res = await doFetch(`${base}/${method}`, {
        method: 'POST',
        headers: json ? { 'content-type': 'application/json' } : undefined,
        body,
        signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      });
    } catch (err) {
      throw new TelegramError(method, 0, err instanceof Error ? err.message : 'network error');
    }
    const payload = (await res.json().catch(() => ({}))) as ApiResponse;
    if (!res.ok || !payload.ok) throw new TelegramError(method, res.status, payload.description ?? 'unknown error', payload.parameters?.retry_after);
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
    getUpdates: (offset?: number) => call('getUpdates', JSON.stringify({ offset, timeout: 0, allowed_updates: ['message'] }), true) as Promise<TelegramUpdate[]>,
  };
}

export type TelegramClient = ReturnType<typeof createTelegramClient>;

export interface TelegramUpdate {
  update_id: number;
  message?: { chat: { id: number; type: string }; text?: string; from?: { first_name?: string } };
}

/** Chat ids that sent /start, for one-time registration of the farmer's chat. */
export function startChatIds(updates: readonly TelegramUpdate[]): string[] {
  return [...new Set(updates.filter((u) => u.message?.text?.trim().startsWith('/start')).map((u) => String(u.message!.chat.id)))];
}
