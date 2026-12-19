import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { TelegramError } from './telegram';

/**
 * Failure handling for delivery: bounded retries with exponential backoff for retryable errors
 * only (429, 5xx, network), honouring Telegram's retry_after; and a dead-letter log for messages
 * that still failed, so nothing is lost silently.
 */

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export const DEFAULT_RETRY: Required<Omit<RetryOptions, 'sleep'>> = { attempts: 3, baseDelayMs: 1_000, maxDelayMs: 30_000 };

export function isRetryable(err: unknown): boolean {
  return err instanceof TelegramError ? err.retryable : true; // unknown errors (e.g. Polly throttling) get a retry
}

export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const attempts = opts.attempts ?? DEFAULT_RETRY.attempts;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isRetryable(err) || i === attempts - 1) break;
      const hinted = err instanceof TelegramError && err.retryAfterSec ? err.retryAfterSec * 1000 : 0;
      const backoff = (opts.baseDelayMs ?? DEFAULT_RETRY.baseDelayMs) * 2 ** i;
      await sleep(Math.min(opts.maxDelayMs ?? DEFAULT_RETRY.maxDelayMs, Math.max(hinted, backoff)));
    }
  }
  throw lastError;
}

export interface DeadLetter {
  ts: string;
  fieldId: string;
  alertTs: string;
  channel: 'text' | 'voice';
  error: string;
  attempts: number;
}

export interface DeadLetterLog {
  record(entry: DeadLetter): void;
}

/** Append-only NDJSON file; never contains tokens or chat ids (errors carry only method and status). */
export function createDeadLetterLog(path: string): DeadLetterLog {
  return {
    record(entry) {
      mkdirSync(dirname(path), { recursive: true });
      appendFileSync(path, `${JSON.stringify(entry)}\n`);
    },
  };
}

export function createMemoryDeadLetterLog(): DeadLetterLog & { entries: DeadLetter[] } {
  const entries: DeadLetter[] = [];
  return { entries, record: (e) => void entries.push(e) };
}
