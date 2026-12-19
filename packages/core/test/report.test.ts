import { describe, expect, it } from 'vitest';
import type { NightRow } from '../src/data/nights';
import { ablationTable, calibrationTable, dewPointAblation, eventTable, modelTable, pairedSkill } from '../src/backtest/report';
import type { BacktestModel, BacktestRecord } from '../src/backtest/run';

const rec = (evening: string, cutoffH: number, model: BacktestModel, predC: number | null, actualC = 4): BacktestRecord => ({
  evening, winter: '2022-2023', cutoffH, product: 'prev-day1', model, actualC, predC,
});

const records: BacktestRecord[] = [
  rec('d1', 2, 'M3', 5), rec('d1', 2, 'M1', 6), rec('d1', 2, 'M2', null), rec('d1', 2, 'B1', 7), rec('d1', 2, 'PALA', 5),
  rec('d2', 2, 'M3', 3), rec('d2', 2, 'M1', 2), rec('d2', 2, 'M2', 3.5), rec('d2', 2, 'B1', null), rec('d2', 2, 'PALA', 3),
];

describe('modelTable', () => {
  it('computes per-model errors on each model’s available nights, with counts', () => {
    const [row] = modelTable(records, 'prev-day1');
    expect(row!.byModel.M3).toMatchObject({ n: 2, maeC: 1 });
    expect(row!.byModel.M2).toMatchObject({ n: 1, maeC: 0.5 });
    expect(row!.byModel.B0.n).toBe(0);
  });
});

describe('pairedSkill', () => {
  it('compares only on pairs where both models answered', () => {
    const [s] = pairedSkill(records, 'prev-day1', 'PALA', 'B1');
    expect(s).toEqual({ cutoffH: 2, n: 1, maeModelC: 1, maeBaselineC: 3, skill: 0.667 });
  });
});

describe('ablationTable', () => {
  it('derives no-curve (M1) and no-blend (M2, else M1) variants on the M3 nights', () => {
    const [a] = ablationTable(records, 'prev-day1');
    expect(a!.full.maeC).toBe(1);
    expect(a!.withoutCoolingCurve.maeC).toBe(2); // |6-4|, |2-4|
    expect(a!.withoutBlend.maeC).toBe(1.25); // M2 missing on d1 -> M1 6 (err 2); d2 M2 3.5 (err 0.5)
  });
});

describe('eventTable', () => {
  it('counts threshold events per cutoff for one model', () => {
    const rows = [rec('a', 2, 'PALA', 3, 3.5), rec('b', 2, 'PALA', 5, 3), rec('c', 2, 'PALA', 3, 6)];
    const [e] = eventTable(rows, 'prev-day1', 'PALA', 4);
    expect(e).toMatchObject({ cutoffH: 2, events: 2, hits: 1, misses: 1, falseAlarms: 1, pod: 0.5 });
  });
});

describe('calibrationTable', () => {
  it('splits misses below and above the band and reports width', () => {
    const band = (evening: string, actualC: number): BacktestRecord => ({ ...rec(evening, 4, 'PALA', 5, actualC), bandLowC: 4, bandHighC: 6 });
    const [c] = calibrationTable([band('a', 5), band('b', 3), band('c', 7), band('d', 4)], 'prev-day1');
    expect(c).toEqual({ cutoffH: 4, n: 4, covered: 2, rate: 0.5, belowRate: 0.25, aboveRate: 0.25, meanWidthC: 2 });
  });
});

describe('dewPointAblation', () => {
  it('shows the dew point matters when the target depends on it', () => {
    const mk = (winter: string, i: number): NightRow => {
      const dew = (i * 7) % 11;
      const t = 10 + ((i * 3) % 7);
      return { winter, tSunsetC: t, dewSunsetC: dew, cloudNightPct: (i * 13) % 100, windNightKmh: (i * 5) % 12, tMinC: 0.2 * t + 0.7 * dew } as NightRow;
    };
    const train = Array.from({ length: 60 }, (_, i) => mk('2016-2017', i));
    const test = Array.from({ length: 30 }, (_, i) => mk('2023-2024', i + 100));
    const r = dewPointAblation(train, test);
    expect(r.test.full.maeC!).toBeLessThan(r.test.withoutDew.maeC!);
    expect(() => dewPointAblation(test, test)).toThrow(/Leakage/);
  });
});
