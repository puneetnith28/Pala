import { describe, expect, it } from 'vitest';
import type { NightRow } from '../src/data/nights';
import { createB0, createB1, trainB0 } from '../src/model/baselines';
import type { SeriesPoint } from '../src/model/series';
import { assertTrainOnly, splitOf } from '../src/model/split';
import type { ModelContext } from '../src/model/types';

const SUNSET = '2017-01-11T12:10:00.000Z';
const SUNRISE = '2017-01-12T01:33:00.000Z';

function trainingNight(winter: string, temps: number[]): NightRow & { series: SeriesPoint[] } {
  const series = temps.map((tempC, h) => ({ ts: new Date(Date.parse(SUNSET) + h * 3_600_000).toISOString(), tempC, rhPct: 70, dewC: 2, cloudPct: 5, windKmh: 3 }));
  return { winter, sunsetTs: SUNSET, sunriseTs: SUNRISE, tMinC: Math.min(...temps), series } as NightRow & { series: SeriesPoint[] };
}

const ctx = (over: Partial<ModelContext> = {}): ModelContext => ({ nowTs: '2017-01-11T14:10:00.000Z', sunsetTs: SUNSET, sunriseTs: SUNRISE, readings: [], ...over });

describe('split guard', () => {
  it('classifies winters and rejects test-winter rows in fitting', () => {
    expect(splitOf('2016-2017')).toBe('train');
    expect(splitOf('2023-2024')).toBe('test');
    expect(() => splitOf('1999-2000')).toThrow();
    expect(() => assertTrainOnly([{ winter: '2022-2023' }], 'fit')).toThrow(/Leakage guard/);
  });
});

describe('B0 persistence', () => {
  const params = trainB0([trainingNight('2016-2017', [12, 10, 8, 7, 6]), trainingNight('2017-2018', [14, 11, 9, 8, 6])]);

  it('learns the mean drop to the minimum per hour after sunset', () => {
    expect(params.dropByHourC.slice(0, 3)).toEqual([7, 4.5, 2.5]); // ((12-6)+(14-6))/2, ((10-6)+(11-6))/2, ...
    expect(params.nights).toBe(2);
  });

  it('refuses to learn from test winters', () => {
    expect(() => trainB0([trainingNight('2023-2024', [10, 8])])).toThrow(/Leakage/);
  });

  it('predicts current temperature minus the drop for the current hour', () => {
    const e = createB0(params).estimate(ctx({ readings: [{ ts: SUNSET, tempC: 12 }, { ts: '2017-01-11T14:10:00.000Z', tempC: 9 }] }));
    expect(e).toMatchObject({ modelId: 'B0', minC: 6.5, minAtTs: SUNRISE });
  });

  it('is unavailable without readings', () => {
    expect(createB0(params).estimate(ctx()).minC).toBeNull();
  });
});

describe('B1 forecast minimum', () => {
  it('takes the lowest forecast hour between now and sunrise', () => {
    const forecast = [
      { ts: '2017-01-11T13:00:00.000Z', tempC: 2 }, // before now: ignored
      { ts: '2017-01-11T20:00:00.000Z', tempC: 5 },
      { ts: '2017-01-12T01:00:00.000Z', tempC: 4.2 },
      { ts: '2017-01-12T03:00:00.000Z', tempC: 1 }, // after sunrise: ignored
    ];
    expect(createB1().estimate(ctx({ forecast }))).toMatchObject({ minC: 4.2, minAtTs: '2017-01-12T01:00:00.000Z' });
  });

  it('is unavailable without a forecast', () => {
    expect(createB1().estimate(ctx()).reasons[0]).toMatch(/no forecast/);
  });
});
