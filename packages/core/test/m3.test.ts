import { describe, expect, it } from 'vitest';
import { bandFor, blend, learnBands, m2Weight, quantile } from '../src/model/m3';
import type { ModelEstimate } from '../src/model/types';

const p = { startH: 1, rampH: 4, wMax: 0.8, rmseScaleC: 0.5 };
const est = (minC: number | null, rmseC?: number): ModelEstimate => ({ modelId: 'x', minC, minAtTs: minC === null ? null : '2017-01-12T01:40:00.000Z', reasons: ['r'], diagnostics: rmseC === undefined ? undefined : { rmseC } });

describe('m2Weight', () => {
  it('is zero before startH, ramps to wMax and never reaches 1', () => {
    expect(m2Weight(0.5, 0, p)).toBe(0);
    expect(m2Weight(3, 0, p)).toBeCloseTo(0.4, 9);
    expect(m2Weight(10, 0, p)).toBeCloseTo(0.8, 9);
  });

  it('shrinks when the cooling-curve fit is poor', () => {
    expect(m2Weight(10, 0.5, p)).toBeCloseTo(0.4, 9);
    expect(m2Weight(10, 2, p)).toBeLessThan(0.1);
  });
});

describe('blend', () => {
  it('mixes the two models by the weight', () => {
    const b = blend(est(4), est(2, 0), 10, p);
    expect(b.minC).toBeCloseTo(0.8 * 2 + 0.2 * 4, 9);
    expect(b.reasons.at(-1)).toMatch(/80% cooling curve/);
  });

  it('falls back to whichever model is available', () => {
    expect(blend(est(4), est(null), 3, p).minC).toBe(4);
    expect(blend(est(null), est(2, 0.1), 3, p).minC).toBe(2);
    expect(blend(est(null), est(null), 3, p).minC).toBeNull();
  });
});

describe('bands', () => {
  it('computes interpolated quantiles', () => {
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(quantile([1, 2, 3, 4, 5], 0.1)).toBeCloseTo(1.4, 9);
    expect(() => quantile([], 0.5)).toThrow();
  });

  it('learns per-hour residual quantiles, drops thin hours and uses the nearest hour', () => {
    const residuals = [
      ...Array.from({ length: 40 }, (_, i) => ({ hour: 0, residual: (i - 20) / 10 })),
      ...Array.from({ length: 40 }, (_, i) => ({ hour: 6, residual: (i - 20) / 40 })),
      { hour: 12, residual: 5 },
    ];
    const bands = learnBands(residuals);
    expect(bands.byHour.map((b) => b.hour)).toEqual([0, 6]);
    const early = bandFor(bands, 0.5);
    const late = bandFor(bands, 11);
    expect(early.high - early.low).toBeGreaterThan(late.high - late.low);
  });
});
