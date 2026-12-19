import { describe, expect, it } from 'vitest';
import { DEFAULT_M2_CONFIG, binReadings, createM2, fitExp, fitSqrt } from '../src/model/m2';
import { nelderMead } from '../src/model/nelder-mead';
import type { ContextReading, ModelContext } from '../src/model/types';

const SUNSET = '2017-01-11T12:10:00.000Z';
const SUNRISE = '2017-01-12T01:40:00.000Z'; // 13.5 h after sunset

/** Readings every `everyMin` minutes for `hours` hours from a known exponential curve. */
function curve(hours: number, everyMin: number, t0: number, tInf: number, tau: number, noise = 0): ContextReading[] {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  return Array.from({ length: Math.floor((hours * 60) / everyMin) + 1 }, (_, i) => {
    const tH = (i * everyMin) / 60;
    return { ts: new Date(Date.parse(SUNSET) + tH * 3_600_000).toISOString(), tempC: tInf + (t0 - tInf) * Math.exp(-tH / tau) + noise * rand() };
  });
}

const ctxFor = (readings: ContextReading[]): ModelContext => ({ nowTs: readings.at(-1)!.ts, sunsetTs: SUNSET, sunriseTs: SUNRISE, readings });

describe('nelderMead', () => {
  it('finds the minimum of the Rosenbrock function', () => {
    const { x } = nelderMead(([a, b]) => (1 - a!) ** 2 + 100 * (b! - a! * a!) ** 2, [-1.2, 1], { maxIterations: 2000, tolerance: 1e-14 });
    expect(x[0]).toBeCloseTo(1, 2);
    expect(x[1]).toBeCloseTo(1, 2);
  });
});

describe('cooling curve fits', () => {
  it('recovers exponential parameters from a clean curve', () => {
    const pts = binReadings(curve(4, 5, 13, -1.5, 4), SUNSET);
    const fit = fitExp(pts, DEFAULT_M2_CONFIG);
    expect(fit.params.tInf).toBeCloseTo(-1.5, 0);
    expect(fit.params.tauH).toBeCloseTo(4, 0);
    expect(fit.rmse).toBeLessThan(0.1);
  });

  it('fits a square-root curve exactly', () => {
    const pts = [0, 1, 4, 9].map((t) => ({ t, y: 12 - 1.5 * Math.sqrt(t) }));
    const fit = fitSqrt(pts);
    expect(fit.params.k).toBeCloseTo(1.5, 9);
    expect(fit.params.t0).toBeCloseTo(12, 9);
  });
});

describe('M2 estimate', () => {
  const m2 = createM2(DEFAULT_M2_CONFIG);

  it('extrapolates a clean frost curve close to the true sunrise value', () => {
    const truth = -1.5 + 14.5 * Math.exp(-13.5 / 4);
    const e = m2.estimate(ctxFor(curve(4, 1, 13, -1.5, 4)));
    expect(e.minC).not.toBeNull();
    expect(Math.abs(e.minC! - truth)).toBeLessThan(0.3);
    expect(e.minAtTs).toBe(SUNRISE);
  });

  it('is unavailable with less than an hour of data', () => {
    const e = m2.estimate(ctxFor(curve(0.5, 1, 13, -1.5, 4)));
    expect(e.minC).toBeNull();
    expect(e.reasons[0]).toMatch(/at least 1 h/);
  });

  it('handles noisy, short input without throwing and never predicts above the latest reading', () => {
    const readings = curve(1.2, 1, 13, 5, 3, 0.8);
    const e = m2.estimate(ctxFor(readings));
    expect(Number.isFinite(e.minC!)).toBe(true);
    expect(e.minC!).toBeLessThanOrEqual(readings.at(-1)!.tempC);
  });

  it('clamps an implausible extrapolation using the sunset dew point', () => {
    // Latest reading after 2 h is about -3.1 C; the curve heads to about -19.6 C by sunrise.
    const steep = createM2({ ...DEFAULT_M2_CONFIG, dewMarginC: 1 }, () => -4);
    const e = steep.estimate(ctxFor(curve(2, 1, 13, -20, 3)));
    expect(e.minC).toBe(-5);
    expect(e.diagnostics?.clamped).toBe(1);
  });

  it('never sets the floor above what the probe has already measured', () => {
    const readings = curve(2, 1, 13, -20, 3);
    const e = createM2({ ...DEFAULT_M2_CONFIG, dewMarginC: 1 }, () => 8).estimate(ctxFor(readings));
    expect(e.minC).toBe(readings.at(-1)!.tempC);
  });

  it('supports the square-root shape', () => {
    const e = createM2({ ...DEFAULT_M2_CONFIG, shape: 'sqrt' }).estimate(ctxFor(curve(3, 1, 13, -1.5, 4)));
    expect(e.reasons.join(' ')).toMatch(/square-root/);
  });
});
