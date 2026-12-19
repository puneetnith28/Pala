import { describe, expect, it } from 'vitest';
import { forecastGap, forecastNightMin } from '../src/data/forecast-gap';
import type { NightRow } from '../src/data/nights';
import { historicalForecastUrl, parseForecastArchiveCsv, parseHistoricalForecast, toForecastArchiveCsv } from '../src/weather/historical-forecast';
import type { HourlyWeather } from '../src/weather/archive';

const hour = (ts: string, tempC: number): HourlyWeather => ({ ts, tempC, rhPct: 80, dewC: 2, cloudPct: 5, windKmh: 3 });
const night = (evening: string, sunsetTs: string, sunriseTs: string, tMinC: number) => ({ evening, sunsetTs, sunriseTs, tMinC }) as NightRow;

describe('historical forecast client', () => {
  it('requests day-ahead variables from the previous-runs API and plain ones from the historical API', () => {
    const prev = new URL(historicalForecastUrl('prev-day1', { lat: 27.39, lon: 79.58 }, '2022-12-01', '2023-03-01'));
    expect(prev.host).toBe('previous-runs-api.open-meteo.com');
    expect(prev.searchParams.get('hourly')).toContain('temperature_2m_previous_day1');
    const hist = new URL(historicalForecastUrl('hist', { lat: 27.39, lon: 79.58 }, '2022-12-01', '2023-03-01'));
    expect(hist.host).toBe('historical-forecast-api.open-meteo.com');
    expect(hist.searchParams.get('hourly')).not.toContain('previous');
  });

  it('keeps temperature-only hours (older day-ahead archives) and round-trips the forecast CSV', () => {
    const json = {
      latitude: 27.4, longitude: 79.5, utc_offset_seconds: 0,
      hourly: {
        time: ['2022-12-01T00:00'],
        temperature_2m_previous_day1: [9.5],
        relative_humidity_2m_previous_day1: [null],
        dew_point_2m_previous_day1: [null],
        cloud_cover_previous_day1: [null],
        wind_speed_10m_previous_day1: [null],
      },
    };
    const { rows } = parseHistoricalForecast('prev-day1', json);
    expect(rows).toEqual([{ ts: '2022-12-01T00:00:00.000Z', tempC: 9.5, rhPct: null, dewC: null, cloudPct: null, windKmh: null }]);
    expect(parseForecastArchiveCsv(toForecastArchiveCsv(rows, 'test'))).toEqual(rows);
  });

  it('parses the suffixed day-ahead columns and drops hours without temperature', () => {
    const json = {
      latitude: 27.4, longitude: 79.5, utc_offset_seconds: 0,
      hourly: {
        time: ['2023-01-16T12:00', '2023-01-16T13:00'],
        temperature_2m_previous_day1: [11, null],
        relative_humidity_2m_previous_day1: [60, 62],
        dew_point_2m_previous_day1: [3, 3],
        cloud_cover_previous_day1: [0, 0],
        wind_speed_10m_previous_day1: [4, 4],
      },
    };
    const parsed = parseHistoricalForecast('prev-day1', json);
    expect(parsed.rows).toEqual([{ ts: '2023-01-16T12:00:00.000Z', tempC: 11, rhPct: 60, dewC: 3, cloudPct: 0, windKmh: 4 }]);
    expect(parsed.missingHours).toBe(1);
  });
});

describe('forecast gap', () => {
  const rows = [hour('2023-01-16T13:00:00.000Z', 9), hour('2023-01-16T14:00:00.000Z', 6), hour('2023-01-16T15:00:00.000Z', 7)];
  const byMs = new Map(rows.map((r) => [Date.parse(r.ts), r]));

  it('takes the minimum over whole hours inside the window and refuses partial coverage', () => {
    expect(forecastNightMin(byMs, '2023-01-16T12:10:00Z', '2023-01-16T15:30:00Z')).toBe(6);
    expect(forecastNightMin(byMs, '2023-01-16T12:10:00Z', '2023-01-16T16:30:00Z')).toBeUndefined();
  });

  it('reports bias, MAE and coverage against the ERA5 minimum', () => {
    const stats = forecastGap(
      [night('2023-01-16', '2023-01-16T12:10:00Z', '2023-01-16T15:30:00Z', 4), night('2023-01-17', '2023-01-17T12:10:00Z', '2023-01-17T15:30:00Z', 4)],
      rows,
    );
    expect(stats).toMatchObject({ nightsCompared: 1, nightsNotCovered: 1, meanBiasC: 2, maeC: 2, rmseC: 2, shareForecastWarmerBy1C: 1 });
  });
});
