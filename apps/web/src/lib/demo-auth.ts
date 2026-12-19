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

/** Fixed-window limiter per client, to blunt key guessing. */
export function createRateLimiter(limit: number, windowMs: number, now: () => number = Date.now) {
  const hits = new Map<string, { start: number; count: number }>();
  return (client: string): boolean => {
    const t = now();
    const entry = hits.get(client);
    if (!entry || t - entry.start >= windowMs) {
      hits.set(client, { start: t, count: 1 });
      if (hits.size > 1000) hits.clear();
      return true;
    }
    entry.count += 1;
    return entry.count <= limit;
  };
}
