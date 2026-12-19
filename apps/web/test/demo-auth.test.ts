import { describe, expect, it } from 'vitest';
import { DemoStartSchema, MIN_DEMO_KEY_LENGTH, createFailureBudget, createRateLimiter, demoKeyMatches, isDemoAction, isStrongDemoKey } from '../src/lib/demo-auth';

describe('demo route guard', () => {
  it('accepts only the configured key', () => {
    expect(demoKeyMatches('take-key', 'take-key')).toBe(true);
    expect(demoKeyMatches('take-key', 'take-kez')).toBe(false);
    expect(demoKeyMatches('take-key', 'take-key-longer')).toBe(false);
    expect(demoKeyMatches(undefined, 'anything')).toBe(false);
    expect(demoKeyMatches('take-key', null)).toBe(false);
    expect(demoKeyMatches('', '')).toBe(false);
  });

  it('knows exactly three actions', () => {
    expect(['start', 'stop', 'reset'].every(isDemoAction)).toBe(true);
    expect(isDemoAction('run-prediction')).toBe(false);
  });

  it('validates the start request strictly', () => {
    expect(DemoStartSchema.safeParse({ source: 'calm-clear-frost', speed: 60 }).success).toBe(true);
    expect(DemoStartSchema.safeParse({ source: '2017-01-11', speed: 'max' }).success).toBe(true);
    expect(DemoStartSchema.safeParse({ source: '../etc', speed: 60 }).success).toBe(false);
    expect(DemoStartSchema.safeParse({ source: 'x', speed: 5 }).success).toBe(false);
    expect(DemoStartSchema.safeParse({ source: 'x', speed: 60, admin: true }).success).toBe(false);
  });

  it('rate-limits per client within a window', () => {
    let t = 0;
    const allow = createRateLimiter(2, 1000, () => t);
    expect([allow('a'), allow('a'), allow('a'), allow('b')]).toEqual([true, true, false, true]);
    t = 1000;
    expect(allow('a')).toBe(true);
  });

  it('prunes expired clients instead of resetting everyone, and fails closed when full', () => {
    let t = 0;
    const allow = createRateLimiter(1, 1000, () => t, 2);
    expect([allow('a'), allow('a')]).toEqual([true, false]);
    expect(allow('b')).toBe(true);
    // Full of live entries: a new client is refused, and 'a' stays limited (no global reset).
    expect(allow('c')).toBe(false);
    expect(allow('a')).toBe(false);
    // Once the window has passed, expired entries are pruned and new clients get in.
    t = 1000;
    expect(allow('c')).toBe(true);
  });

  it('blocks every client once too many wrong keys arrive, whatever address they claim', () => {
    let t = 0;
    const budget = createFailureBudget(3, 60_000, () => t);
    expect(budget.blocked()).toBe(false);
    budget.recordFailure();
    budget.recordFailure();
    expect(budget.blocked()).toBe(false);
    budget.recordFailure();
    expect(budget.blocked()).toBe(true);
    t = 60_000;
    expect(budget.blocked()).toBe(false);
  });

  it('requires a demo access key long enough to resist guessing', () => {
    expect(isStrongDemoKey(undefined)).toBe(false);
    expect(isStrongDemoKey('take-key')).toBe(false);
    expect(isStrongDemoKey('x'.repeat(MIN_DEMO_KEY_LENGTH))).toBe(true);
  });
});
