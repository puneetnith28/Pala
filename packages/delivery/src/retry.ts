import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { DeliveryFailureKind } from '@pala/core';
import { TelegramError } from './telegram';

/**
 * Failure handling for delivery: bounded retries with exponential backoff for retryable errors
 * only (5xx, connection errors); a rate limit (429) gets one retry after Telegram's retry_after,
 * and only if that wait is short; and a dead-letter log for messages that still failed, so
 * nothing is lost silently. Anything not retried here is left to the next prediction run.
 */

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export const DEFAULT_RETRY: Required<Omit<RetryOptions, 'sleep'>> = { attempts: 3, baseDelayMs: 1_000, maxDelayMs: 30_000 };
/** Longest retry_after honoured in-run; a longer one fails now and the next run tries again. */
export const MAX_RATE_LIMIT_WAIT_MS = 10_000;
/** Retries after a 429 within one send; a second 429 gives up. */
export const RATE_LIMIT_RETRIES = 1;
/** Wait used when a 429 carries no retry_after. */
const DEFAULT_RATE_LIMIT_WAIT_MS = 1_000;

export function isRetryable(err: unknown): boolean {
  return err instanceof TelegramError ? err.retryable : true; // unknown errors (e.g. Polly throttling) get a retry
}

/** How long to wait before retrying a 429, or undefined when it must not be retried now. */
function rateLimitWait(err: TelegramError, retriesSoFar: number): number | undefined {
  if (retriesSoFar >= RATE_LIMIT_RETRIES) return undefined;
  const waitMs = err.retryAfterSec !== undefined ? err.retryAfterSec * 1000 : DEFAULT_RATE_LIMIT_WAIT_MS;
  return waitMs <= MAX_RATE_LIMIT_WAIT_MS ? waitMs : undefined;
}

export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const attempts = opts.attempts ?? DEFAULT_RETRY.attempts;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let lastError: unknown;
  let rateLimitRetries = 0;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isRetryable(err) || i === attempts - 1) break;
      if (err instanceof TelegramError && err.status === 429) {
        const waitMs = rateLimitWait(err, rateLimitRetries);
        if (waitMs === undefined) break;
        rateLimitRetries++;
        await sleep(waitMs);
        continue;
      }
      await sleep(Math.min(opts.maxDelayMs ?? DEFAULT_RETRY.maxDelayMs, (opts.baseDelayMs ?? DEFAULT_RETRY.baseDelayMs) * 2 ** i));
    }
  }
  throw lastError;
}

/** Why a send failed, for the alert record, the dashboard and the recovery decision. */
export function failureKind(err: unknown): DeliveryFailureKind {
  if (!(err instanceof TelegramError)) return 'other';
  if (err.timedOut) return 'timeout';
  if (err.status === 0) return 'network';
  if (err.status === 401) return 'unauthorized';
  if (err.status === 403) return 'blocked';
  if (err.status === 429) return 'rate-limited';
  if (err.status >= 500) return 'server';
  return err.status >= 400 ? 'rejected' : 'other';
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
