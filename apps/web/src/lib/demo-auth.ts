import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

/**
 * Server-side guard for the demo control route. The browser presents the demo access key; the
 * dashboard server checks it and only then calls the API with the admin key, which never leaves
 * the server. Comparison is constant-time over hashes, so length differences leak nothing.
 */

export const DEMO_ACTIONS = ['start', 'stop', 'reset'] as const;
export type DemoAction = (typeof DEMO_ACTIONS)[number];

export const isDemoAction = (v: string): v is DemoAction => (DEMO_ACTIONS as readonly string[]).includes(v);

export const DemoStartSchema = z
  .object({
    source: z.string().regex(/^[a-z0-9-]{1,64}$/),
    speed: z.union([z.literal(60), z.literal(600), z.literal('max')]),
  })
  .strict();

const digest = (s: string) => createHash('sha256').update(s, 'utf8').digest();

export function demoKeyMatches(expected: string | undefined, presented: string | null | undefined): boolean {
  if (!expected || !presented) return false;
  return timingSafeEqual(digest(expected), digest(presented));
}

/** Shorter demo access keys are refused: the demo can reset the in-memory store. */
export const MIN_DEMO_KEY_LENGTH = 16;

export const isStrongDemoKey = (key: string | undefined): key is string => typeof key === 'string' && key.length >= MIN_DEMO_KEY_LENGTH;

/**
 * Fixed-window limiter per client, to blunt key guessing. Expired entries are pruned when the
 * table is full; if it is still full, new clients are refused (fail closed) rather than wiping
 * everyone's counts, which would let a flood of fake addresses reset the limit.
 */
export function createRateLimiter(limit: number, windowMs: number, now: () => number = Date.now, maxClients = 1000) {
  const hits = new Map<string, { start: number; count: number }>();
  return (client: string): boolean => {
    const t = now();
    const entry = hits.get(client);
    if (entry && t - entry.start < windowMs) {
      entry.count += 1;
      return entry.count <= limit;
    }
    if (!entry && hits.size >= maxClients) {
      for (const [key, e] of hits) if (t - e.start >= windowMs) hits.delete(key);
      if (hits.size >= maxClients) return false;
    }
    hits.set(client, { start: t, count: 1 });
    return true;
  };
}

/**
 * A budget of wrong keys shared by all clients. Client addresses come from a header the caller
 * controls, so the per-client limiter alone can be dodged; this one cannot.
 */
export function createFailureBudget(limit: number, windowMs: number, now: () => number = Date.now) {
  let start = now();
  let failures = 0;
  const roll = () => {
    if (now() - start >= windowMs) {
      start = now();
      failures = 0;
    }
  };
  return {
    blocked: (): boolean => {
      roll();
      return failures >= limit;
    },
    recordFailure: (): void => {
      roll();
      failures += 1;
    },
  };
}
