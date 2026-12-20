import { formatIstClock } from '@pala/core';
import type { MessageKind } from './policy';

/**
 * Demo-safe mode for real Telegram sends during demos (simulated or replayed data). A demo reset
 * clears the alert history, so without this every take would message the phone again. The guard
 * lives outside the store, so resets do not refill it.
 * - Only the messages that tell the story reach the phone: first alert, escalation, all-clear.
 * - At most `perHour` real sends in any rolling hour of wall-clock time (demo data time runs fast).
 * Anything refused is kept as a dry run by the caller. Live sensor data never uses this guard.
 */

export const DEMO_LIVE_KINDS: readonly MessageKind[] = ['alert', 'escalation', 'all-clear'];
const WINDOW_MS = 3_600_000;

export interface DemoSendGuard {
  /** True, and the send is counted, when this message may go to the phone for real. */
  take(kind: MessageKind): boolean;
  /** Real sends still allowed in the current hour. */
  remaining(): number;
  /** The budget for display: per hour, remaining, and when the oldest counted send expires. */
  status(): DemoBudget;
}

export interface DemoBudget {
  perHour: number;
  remaining: number;
  /** Only when the budget is used up: the time (UTC ISO) the next real send is allowed. */
  nextFreeAt?: string;
}

export function createDemoSendGuard(opts: { perHour: number; now?: () => number }): DemoSendGuard {
  if (!Number.isInteger(opts.perHour) || opts.perHour < 0) throw new RangeError('perHour must be a whole number of 0 or more');
  const now = opts.now ?? Date.now;
  let sentAt: readonly number[] = [];
  const inWindow = () => {
    const cutoff = now() - WINDOW_MS;
    sentAt = sentAt.filter((t) => t > cutoff);
    return sentAt.length;
  };
  return {
    take(kind) {
      if (!DEMO_LIVE_KINDS.includes(kind) || inWindow() >= opts.perHour) return false;
      sentAt = [...sentAt, now()];
      return true;
    },
    remaining: () => Math.max(0, opts.perHour - inWindow()),
    status() {
      const remaining = Math.max(0, opts.perHour - inWindow());
      const oldest = sentAt[0];
      const nextFreeAt = remaining === 0 && oldest !== undefined ? new Date(oldest + WINDOW_MS).toISOString() : undefined;
      return { perHour: opts.perHour, remaining, ...(nextFreeAt ? { nextFreeAt } : {}) };
    },
  };
}

/** One line for operators: how alerts reach Telegram now, and the demo budget if one applies. */
export function describeTelegramDelivery(info: { deliveryMode: 'live' | 'dry-run' | 'off'; demoBudget?: DemoBudget }): string {
  if (info.deliveryMode === 'off') return 'Telegram: alert delivery is not configured on this API.';
  if (info.deliveryMode === 'dry-run') return 'Telegram: dry run. Nothing is sent to the phone (set DELIVERY_MODE=live to send).';
  const b = info.demoBudget;
  if (!b) return 'Telegram: live, no demo limit (live sensor data).';
  const head = `Telegram: live, demo-safe. ${b.remaining} of ${b.perHour} real sends left this hour`;
  if (!b.nextFreeAt) return `${head}.`;
  return `${head}; the next real send is allowed at ${formatIstClock(b.nextFreeAt)} IST. Until then, takes are dry runs.`;
}
