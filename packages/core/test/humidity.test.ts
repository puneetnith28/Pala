import { describe, expect, it } from 'vitest';
import { dewPoint, resolveDewPoint, wetBulb } from '../src/model/humidity';

describe('dewPoint', () => {
  // Standard psychrometric reference pairs (dew point rounded to 0.1 C).
  const refs: [number, number, number][] = [
    [20, 50, 9.3],
    [30, 70, 23.9],
    [5, 90, 3.5],
    [-5, 80, -7.9],
  ];
  for (const [t, rh, td] of refs) {
    it(`${t} C at ${rh}% gives about ${td} C`, () => {
      expect(Math.abs(dewPoint(t, rh) - td)).toBeLessThanOrEqual(0.2);
    });
  }

  it('equals air temperature at 100% RH and never exceeds it', () => {
    expect(dewPoint(10, 100)).toBeCloseTo(10, 6);
    for (let t = -10; t <= 40; t += 5) for (let rh = 1; rh <= 100; rh += 11) expect(dewPoint(t, rh)).toBeLessThanOrEqual(t);
  });

  it('stays finite at 0% RH (clamped) and rejects non-finite input', () => {
    expect(Number.isFinite(dewPoint(15, 0))).toBe(true);
    expect(() => dewPoint(Number.NaN, 50)).toThrow(RangeError);
  });
});

describe('wetBulb', () => {
  it('reproduces the Stull (2011) worked example: 20 C, 50% gives 13.7 C', () => {
    expect(wetBulb(20, 50)).toBeCloseTo(13.7, 1);
  });

  it('lies between dew point and air temperature', () => {
    const t = 12;
    const rh = 65;
    expect(wetBulb(t, rh)).toBeLessThan(t);
    expect(wetBulb(t, rh)).toBeGreaterThan(dewPoint(t, rh));
  });
});

describe('resolveDewPoint', () => {
  it('prefers the probe humidity and falls back to the forecast dew point', () => {
    expect(resolveDewPoint({ tempC: 20, rhPct: 50 }, 3)?.source).toBe('sensor');
    expect(resolveDewPoint({ tempC: 20 }, 3)).toEqual({ dewC: 3, source: 'forecast' });
    expect(resolveDewPoint(undefined, undefined)).toBeUndefined();
  });
});
