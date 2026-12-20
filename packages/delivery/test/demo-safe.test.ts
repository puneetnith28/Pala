import { describe, expect, it } from 'vitest';
import { DEMO_LIVE_KINDS, createDemoSendGuard, describeTelegramDelivery } from '../src/demo-safe';

const HOUR = 3_600_000;

describe('demo-safe live send guard', () => {
  it('lets only the first alert, the escalation and the all-clear reach a phone', () => {
    expect([...DEMO_LIVE_KINDS]).toEqual(['alert', 'escalation', 'all-clear']);
    const guard = createDemoSendGuard({ perHour: 10, now: () => 0 });
    expect(guard.take('update')).toBe(false);
    expect(guard.take('de-escalation')).toBe(false);
    expect(guard.take('alert')).toBe(true);
    expect(guard.take('escalation')).toBe(true);
    expect(guard.take('all-clear')).toBe(true);
  });

  it('caps real sends per rolling hour of wall-clock time, across demo takes', () => {
    let t = 0;
    const guard = createDemoSendGuard({ perHour: 3, now: () => t });
    expect(['alert', 'escalation', 'all-clear'].map((k) => guard.take(k as 'alert'))).toEqual([true, true, true]);
    // A second take a minute later: the same three messages stay dry runs.
    t = 60_000;
    expect(['alert', 'escalation', 'all-clear'].map((k) => guard.take(k as 'alert'))).toEqual([false, false, false]);
    expect(guard.remaining()).toBe(0);
    // An hour after the first send, the budget is back.
    t = HOUR + 1;
    expect(guard.take('alert')).toBe(true);
    expect(guard.remaining()).toBe(2);
  });

  it('reports the budget: per hour, remaining, and when the next real send frees up', () => {
    let t = 1_000;
    const guard = createDemoSendGuard({ perHour: 2, now: () => t });
    expect(guard.status()).toEqual({ perHour: 2, remaining: 2 });
    guard.take('alert');
    t = 61_000;
    guard.take('escalation');
    expect(guard.status()).toEqual({ perHour: 2, remaining: 0, nextFreeAt: new Date(1_000 + HOUR).toISOString() });
    t = 1_000 + HOUR + 1;
    expect(guard.status()).toEqual({ perHour: 2, remaining: 1 });
  });

  it('sends nothing real when the hourly budget is zero', () => {
    const guard = createDemoSendGuard({ perHour: 0, now: () => 0 });
    expect(guard.take('alert')).toBe(false);
  });

  it('refuses a negative or fractional budget', () => {
    expect(() => createDemoSendGuard({ perHour: -1 })).toThrow(/perHour/);
    expect(() => createDemoSendGuard({ perHour: 1.5 })).toThrow(/perHour/);
  });
});

describe('demo budget description', () => {
  it('says plainly what the phone will get', () => {
    expect(describeTelegramDelivery({ deliveryMode: 'dry-run' })).toBe('Telegram: dry run. Nothing is sent to the phone (set DELIVERY_MODE=live to send).');
    expect(describeTelegramDelivery({ deliveryMode: 'off' })).toBe('Telegram: alert delivery is not configured on this API.');
    expect(describeTelegramDelivery({ deliveryMode: 'live' })).toBe('Telegram: live, no demo limit (live sensor data).');
    expect(describeTelegramDelivery({ deliveryMode: 'live', demoBudget: { perHour: 3, remaining: 2 } })).toBe(
      'Telegram: live, demo-safe. 2 of 3 real sends left this hour.',
    );
    expect(describeTelegramDelivery({ deliveryMode: 'live', demoBudget: { perHour: 3, remaining: 0, nextFreeAt: '2026-12-20T05:35:00.000Z' } })).toBe(
      'Telegram: live, demo-safe. 0 of 3 real sends left this hour; the next real send is allowed at 11:05 AM IST. Until then, takes are dry runs.',
    );
  });
});
