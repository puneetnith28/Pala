import { describe, expect, it } from 'vitest';
import { applyOffset, assumedOffset, describeOffset, estimateOffset } from '../src/model/offset';

const night = (evening: string, observedMinC: number, forecastMinC: number) => ({ evening, observedMinC, forecastMinC });

describe('estimateOffset', () => {
  it('stays in the learning state until enough distinct nights exist', () => {
    const e = estimateOffset([night('2026-12-10', 2, 4), night('2026-12-10', 2, 4), night('2026-12-11', 1, 3)]);
    expect(e).toEqual({ state: 'learning', offsetC: null, nights: 2, needed: 3 });
    expect(describeOffset(e)).toBe('learning your field (2 of 3 nights)');
    expect(applyOffset(4, e)).toBe(4);
  });

  it('recovers a synthetic -2 C offset robustly despite one outlier night', () => {
    const nights = [night('d1', 2, 4), night('d2', 1.1, 3), night('d3', 3, 5.1), night('d4', 6, 4), night('d5', 0, 2)];
    const e = estimateOffset(nights);
    expect(e.state).toBe('ready');
    expect(e.offsetC).toBe(-2);
    expect(describeOffset(e)).toBe('your field vs forecast: -2.0 C (median of 5 nights)');
    expect(applyOffset(3, e)).toBe(1);
  });

  it('labels a demo offset as assumed, never as measured', () => {
    const a = assumedOffset(-1.5);
    expect(describeOffset(a)).toMatch(/assumed.*not measured/);
    expect(applyOffset(4, a)).toBe(2.5);
  });
});
