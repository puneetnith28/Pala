import { describe, expect, it } from 'vitest';
import { DEMO_LIVE_KINDS, createDemoSendGuard } from '../src/demo-safe';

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

  it('sends nothing real when the hourly budget is zero', () => {
    const guard = createDemoSendGuard({ perHour: 0, now: () => 0 });
    expect(guard.take('alert')).toBe(false);
  });

  it('refuses a negative or fractional budget', () => {
    expect(() => createDemoSendGuard({ perHour: -1 })).toThrow(/perHour/);
    expect(() => createDemoSendGuard({ perHour: 1.5 })).toThrow(/perHour/);
  });
});
