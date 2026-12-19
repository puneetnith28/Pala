import { describe, expect, it } from 'vitest';
import { DemoStartSchema, createRateLimiter, demoKeyMatches, isDemoAction } from '../src/lib/demo-auth';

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
});
