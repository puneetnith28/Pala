import { describe, expect, it } from 'vitest';
import type { NightRow } from '../src/data/nights';
import { createM1, trainM1 } from '../src/model/m1';
import { fitOls, predictLinear, solveLinear } from '../src/model/ols';

/** Tiny seeded generator for test data (mulberry32 plus Box-Muller). */
function createRng(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gaussian = (sd: number) => sd * Math.sqrt(-2 * Math.log(Math.max(next(), 1e-12))) * Math.cos(2 * Math.PI * next());
  return { next, gaussian };
}

describe('ols', () => {
  it('solves a linear system exactly', () => {
    expect(solveLinear([[2, 1], [1, 3]], [3, 5]).map((v) => Math.round(v * 1e9) / 1e9)).toEqual([0.8, 1.4]);
  });

  it('recovers known coefficients from noiseless data', () => {
    const rows = Array.from({ length: 20 }, (_, i) => [i, (i * 7) % 5]);
    const y = rows.map(([a, b]) => 1.5 + 2 * a! - 0.5 * b!);
    const beta = fitOls(rows, y);
    expect(beta.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([1.5, 2, -0.5]);
    expect(predictLinear(beta, [3, 1])).toBeCloseTo(7, 9);
  });

  it('rejects collinear features and too few rows', () => {
    expect(() => fitOls([[1, 2], [2, 4], [3, 6], [4, 8]], [1, 2, 3, 4])).toThrow(/singular/);
    expect(() => fitOls([[1]], [1])).toThrow(/at least/);
  });
});

function syntheticNights(): NightRow[] {
  const rng = createRng(9);
  const winters = ['2015-2016', '2016-2017', '2017-2018', '2018-2019'];
  return winters.flatMap((winter) =>
    Array.from({ length: 60 }, () => {
      const tSunsetC = 10 + rng.next() * 10;
      const dewSunsetC = tSunsetC - 3 - rng.next() * 8;
      const cloudNightPct = rng.next() * 100;
      const windNightKmh = rng.next() * 15;
      const tMinC = 0.3 * tSunsetC + 0.6 * dewSunsetC + 0.04 * cloudNightPct + 0.1 * windNightKmh + rng.gaussian(0.3);
      return { winter, tSunsetC, dewSunsetC, cloudNightPct, windNightKmh, tMinC, radiationLike: cloudNightPct <= 20 && windNightKmh <= 8 } as NightRow;
    }),
  );
}

describe('M1 regression', () => {
  const params = trainM1(syntheticNights());

  it('recovers the generating relationship and reports CV error', () => {
    expect(params.all[1]).toBeCloseTo(0.3, 1);
    expect(params.all[2]).toBeCloseTo(0.6, 1);
    expect(params.cv.folds).toBe(4);
    expect(params.trainMaeC).toBeLessThan(0.4);
    expect(['single', 'split']).toContain(params.variant);
  });

  it('refuses test-winter nights', () => {
    expect(() => trainM1([{ ...syntheticNights()[0]!, winter: '2024-2025' }])).toThrow(/Leakage/);
  });

  const ctx = {
    nowTs: '2017-01-11T14:10:00.000Z',
    sunsetTs: '2017-01-11T12:10:00.000Z',
    sunriseTs: '2017-01-12T01:33:00.000Z',
    readings: [{ ts: '2017-01-11T12:12:00.000Z', tempC: 15, rhPct: 50 }],
    forecast: [
      { ts: '2017-01-11T12:00:00.000Z', tempC: 14, dewC: 4, cloudPct: 0, windKmh: 4 },
      { ts: '2017-01-11T18:00:00.000Z', tempC: 8, dewC: 4, cloudPct: 10, windKmh: 2 },
    ],
  };

  it('uses probe temperature and humidity at sunset with forecast cloud and wind', () => {
    const e = createM1(params).estimate(ctx);
    expect(e.minC).not.toBeNull();
    expect(e.reasons[0]).toMatch(/probe/);
    expect(e.diagnostics?.degraded).toBe(0);
  });

  it('falls back to typical cloud and wind without a forecast and says so', () => {
    const e = createM1(params).estimate({ ...ctx, forecast: undefined });
    expect(e.diagnostics?.degraded).toBe(1);
    expect(e.reasons.join(' ')).toMatch(/degraded/);
  });

  it('is unavailable with neither probe humidity nor forecast dew point', () => {
    const e = createM1(params).estimate({ ...ctx, readings: [{ ts: ctx.readings[0]!.ts, tempC: 15 }], forecast: undefined });
    expect(e.minC).toBeNull();
  });
});
