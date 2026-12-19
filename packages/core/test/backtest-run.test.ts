import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { NightRow } from '../src/data/nights';
import { archivedForecastFor, parseRecordsCsv, recordsToCsv, runBacktest } from '../src/backtest/run';
import { loadTrainedModels } from '../src/model/load-models';
import { thresholdsFor } from '../src/model/thresholds';
import type { SeriesPoint } from '../src/model/series';
import type { ForecastArchiveRow } from '../src/weather/historical-forecast';

const models = loadTrainedModels(fileURLToPath(new URL('../../../models', import.meta.url)));
const SUNSET = '2023-01-16T12:10:00.000Z';
const SUNRISE = '2023-01-17T01:33:00.000Z';
const H = 3_600_000;

function testNight(): NightRow & { series: SeriesPoint[] } {
  const series = [{ ts: SUNSET, tempC: 13 }, ...Array.from({ length: 13 }, (_, i) => ({ ts: new Date(Date.parse('2023-01-16T13:00:00Z') + i * H).toISOString(), tempC: 12 - i * 0.6 }))].map(
    (p) => ({ ...p, rhPct: 70, dewC: 3, cloudPct: 5, windKmh: 3 }),
  );
  return { evening: '2023-01-16', winter: '2022-2023', sunsetTs: SUNSET, sunriseTs: SUNRISE, tMinC: Math.min(...series.map((p) => p.tempC)), series } as unknown as NightRow & { series: SeriesPoint[] };
}

function forecastRows(withVars: boolean, missingHour?: string): Map<number, ForecastArchiveRow> {
  const rows: ForecastArchiveRow[] = Array.from({ length: 16 }, (_, i) => ({
    ts: new Date(Date.parse('2023-01-16T12:00:00Z') + i * H).toISOString(),
    tempC: 10 - i * 0.4,
    rhPct: withVars ? 80 : null,
    dewC: withVars ? 3 : null,
    cloudPct: withVars ? 5 : null,
    windKmh: withVars ? 3 : null,
  })).filter((r) => r.ts !== missingHour);
  return new Map(rows.map((r) => [Date.parse(r.ts), r]));
}

describe('archivedForecastFor', () => {
  it('returns whole-hour coverage of the night and maps missing variables to undefined', () => {
    const fc = archivedForecastFor(forecastRows(false), SUNSET, SUNRISE)!;
    expect(fc[0]!.ts).toBe('2023-01-16T12:00:00.000Z');
    expect(fc.at(-1)!.ts).toBe('2023-01-17T02:00:00.000Z');
    expect(fc[0]!.cloudPct).toBeUndefined();
  });

  it('refuses a forecast with a missing hour', () => {
    expect(archivedForecastFor(forecastRows(true, '2023-01-16T20:00:00.000Z'), SUNSET, SUNRISE)).toBeUndefined();
  });
});

describe('runBacktest', () => {
  const result = runBacktest({
    nights: [testNight(), { ...testNight(), winter: '2016-2017', evening: '2017-01-16' }],
    forecasts: { 'prev-day1': forecastRows(false), hist: forecastRows(true) },
    models,
    thresholds: thresholdsFor('potato'),
    cutoffs: [0, 2, 4],
    split: 'test',
  });

  it('evaluates only nights of the requested split', () => {
    expect(result.nights).toBe(1);
    expect(new Set(result.records.map((r) => r.winter))).toEqual(new Set(['2022-2023']));
  });

  it('records every model for every product and cutoff', () => {
    expect(result.records).toHaveLength(2 * 3 * 6);
    const pala = result.records.filter((r) => r.model === 'PALA');
    expect(pala.every((r) => r.bandLowC !== undefined && r.risk !== undefined)).toBe(true);
  });

  it('never lets the model see readings after the cutoff', () => {
    // At cutoff 0 only the sunset reading exists, so the cooling curve cannot be fitted yet.
    const m2At0 = result.records.find((r) => r.model === 'M2' && r.cutoffH === 0)!;
    expect(m2At0.predC).toBeNull();
  });

  it('B1 is the archived forecast minimum, never the ERA5 truth', () => {
    const b1 = result.records.find((r) => r.model === 'B1' && r.product === 'hist' && r.cutoffH === 0)!;
    expect(b1.predC).not.toBe(b1.actualC);
  });

  it('round-trips records through CSV', () => {
    const parsed = parseRecordsCsv(recordsToCsv(result.records));
    expect(parsed).toHaveLength(result.records.length);
    expect(parsed[0]!.model).toBe('PALA');
    expect(parsed[0]!.bandLowC).toBeCloseTo(result.records[0]!.bandLowC!, 2);
  });
});
