import { describe, expect, it } from 'vitest';
import { EVENT_THRESHOLDS_C, coverage, eventScores, pointErrors } from '../src/backtest/metrics';

describe('pointErrors (hand-calculated)', () => {
  it('computes MAE, RMSE and bias', () => {
    // errors: +1, -1, +2  -> MAE 4/3, RMSE sqrt(6/3)=1.414, bias 2/3
    const e = pointErrors([
      { pred: 3, actual: 2 },
      { pred: 4, actual: 5 },
      { pred: 6, actual: 4 },
    ]);
    expect(e).toEqual({ n: 3, maeC: 1.333, rmseC: 1.414, biasC: 0.667 });
  });

  it('returns nulls for an empty set', () => {
    expect(pointErrors([])).toEqual({ n: 0, maeC: null, rmseC: null, biasC: null });
  });
});

describe('eventScores (hand-calculated)', () => {
  const pairs = [
    { pred: 1, actual: 1.5 }, // hit
    { pred: 3, actual: 1 }, // miss
    { pred: 1.5, actual: 5 }, // false alarm
    { pred: 6, actual: 7 }, // correct negative
    { pred: 2, actual: 2 }, // hit (at the threshold counts)
  ];

  it('fills the contingency table and derives POD, FAR and CSI', () => {
    expect(eventScores(pairs, 2)).toEqual({
      thresholdC: 2,
      events: 3,
      nonEvents: 2,
      hits: 2,
      misses: 1,
      falseAlarms: 1,
      correctNegatives: 1,
      pod: 0.667,
      far: 0.333,
      csi: 0.5,
    });
  });

  it('reports null rates, never zero, when there are no events', () => {
    const s = eventScores([{ pred: 8, actual: 9 }], 0);
    expect(s).toMatchObject({ events: 0, pod: null, far: null, csi: null, correctNegatives: 1 });
  });

  it('uses thresholds fixed in advance', () => {
    expect(EVENT_THRESHOLDS_C).toEqual([4, 2, 0]);
  });
});

describe('coverage', () => {
  it('counts actual values inside the band, inclusive', () => {
    expect(coverage([{ low: 1, high: 3, actual: 3 }, { low: 1, high: 3, actual: 3.1 }, { low: 0, high: 2, actual: 1 }])).toEqual({ n: 3, covered: 2, rate: 0.667 });
    expect(coverage([])).toEqual({ n: 0, covered: 0, rate: null });
  });
});
