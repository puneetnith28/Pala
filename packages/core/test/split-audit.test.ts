import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseNightsCsv } from '../src/data/nights';
import { trainB0 } from '../src/model/baselines';
import { DEFAULT_CUTOFF_HOURS, cutoffContext } from '../src/model/harness';
import { trainM1 } from '../src/model/m1';
import { indexHourly, nightSeries } from '../src/model/series';
import { TEST_WINTERS, TRAIN_WINTERS, splitOf } from '../src/model/split';
import { trainBlend } from '../src/model/train-blend';
import { parseHourlyCsv } from '../src/weather/hourly-csv';

/**
 * Leakage audit: proves that every fitted parameter comes from training winters only and that
 * the backtest harness never exposes data from after the cutoff.
 */
const root = (p: string) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));
const nights = parseNightsCsv(readFileSync(root('data/nights/farrukhabad.csv'), 'utf8'));
const hourly = readdirSync(root('data/raw/farrukhabad'))
  .filter((f) => f.startsWith('era5-') && f.endsWith('.csv'))
  .flatMap((f) => parseHourlyCsv(readFileSync(root(`data/raw/farrukhabad/${f}`), 'utf8')));
const byMs = indexHourly(hourly);
const withSeries = nights.flatMap((n) => {
  const series = nightSeries(n, byMs);
  return series ? [{ ...n, series }] : [];
});
const train = withSeries.filter((n) => splitOf(n.winter) === 'train');
const test = withSeries.filter((n) => splitOf(n.winter) === 'test');
const modelFile = (name: string) => JSON.parse(readFileSync(root(`models/${name}`), 'utf8'));

describe('time split', () => {
  it('train and test winters are disjoint and cover every winter in the dataset', () => {
    expect(TRAIN_WINTERS.filter((w) => TEST_WINTERS.includes(w))).toEqual([]);
    const all = [...new Set(nights.map((n) => n.winter))].sort();
    expect(all).toEqual([...TRAIN_WINTERS, ...TEST_WINTERS].sort());
  });

  it('every test winter is later than every training winter', () => {
    expect([...TRAIN_WINTERS].sort().at(-1)! < [...TEST_WINTERS].sort()[0]!).toBe(true);
  });
});

describe('leakage audit of the committed models', () => {
  it('model files record exactly the training winters and training night count', () => {
    for (const name of ['b0.json', 'm1.json', 'm3.json']) {
      const meta = modelFile(name).meta;
      expect(meta.trainWinters).toEqual([...TRAIN_WINTERS]);
      expect(meta.trainNights).toBe(train.length);
    }
  });

  it('retraining on training winters alone reproduces the committed parameters exactly', () => {
    expect(trainB0(train)).toEqual(modelFile('b0.json').params);
    const m1 = trainM1(train);
    expect(m1).toEqual(modelFile('m1.json').params);
    expect(trainBlend(train, m1, DEFAULT_CUTOFF_HOURS)).toEqual(modelFile('m3.json').params);
  }, 60_000);

  it('every fitting routine rejects test-winter rows', () => {
    const leak = [...train.slice(0, 50), test[0]!];
    expect(() => trainB0(leak)).toThrow(/Leakage/);
    expect(() => trainM1(leak)).toThrow(/Leakage/);
    expect(() => trainBlend(leak, trainM1(train), [2])).toThrow(/Leakage/);
  });
});

describe('cutoff discipline of the backtest harness', () => {
  it('no context ever contains a reading after its cutoff, across every test night', () => {
    let checked = 0;
    for (const night of test) {
      for (const cutoffH of DEFAULT_CUTOFF_HOURS) {
        const ctx = cutoffContext(night, cutoffH);
        if (!ctx) continue;
        checked++;
        expect(ctx.readings.every((r) => r.ts <= ctx.nowTs)).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(3000);
  });
});
