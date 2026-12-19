import { describe, expect, it } from 'vitest';
import type { NightRow } from '../src/data/nights';
import { errorsByBucket, minimumQuartileEdges, worstNights } from '../src/backtest/errors';
import type { BacktestRecord } from '../src/backtest/run';

const night = (evening: string, cloudNightPct: number, windNightKmh: number) =>
  [evening, { evening, cloudNightPct, windNightKmh, dewSunsetC: 2, radiationLike: cloudNightPct <= 20 } as NightRow] as const;
const nights = new Map([night('d1', 5, 2), night('d2', 90, 3), night('d3', 10, 12)]);
const rec = (evening: string, predC: number, actualC: number): BacktestRecord => ({ evening, winter: '2022-2023', cutoffH: 4, product: 'prev-day1', model: 'PALA', actualC, predC });
const records = [rec('d1', 5, 4.5), rec('d2', 6, 9), rec('d3', 8, 7)];

describe('error analysis', () => {
  it('ranks the worst nights by absolute error with their conditions', () => {
    const w = worstNights(records, nights, 'prev-day1', 'PALA', 4, 2);
    expect(w.map((x) => [x.evening, x.errorC])).toEqual([['d2', -3], ['d3', 1]]);
    expect(w[0]!.cloudNightPct).toBe(90);
  });

  it('buckets errors by a night condition', () => {
    const b = errorsByBucket(records, nights, 'prev-day1', 'PALA', 4, (n) => n.cloudNightPct, [20, 50], '%');
    expect(b.map((x) => [x.label, x.errors.n])).toEqual([['< 20 %', 2], ['20-50 %', 0], ['≥ 50 %', 1]]);
    expect(b[2]!.errors.biasC).toBe(-3);
  });

  it('computes quartile edges of the actual minimum', () => {
    expect(minimumQuartileEdges(records)).toEqual([5.8, 7, 8]);
  });
});
