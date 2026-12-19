import { describe, expect, it } from 'vitest';
import { archiveUrl, parseArchive, toHourlyCsv, winterRange } from '../src/weather/archive';

const response = {
  latitude: 27.5,
  longitude: 79.5,
  utc_offset_seconds: 0,
  hourly: {
    time: ['2023-01-16T12:00', '2023-01-16T13:00', '2023-01-16T14:00'],
    temperature_2m: [12.1, 9.4, 7.9],
    relative_humidity_2m: [60, 66, null],
    dew_point_2m: [4.4, 3.2, 2.5],
    cloud_cover: [5, 3, 2],
    wind_speed_10m: [3.1, 2.4, 2.0],
  },
};

describe('archive client', () => {
  it('requests ERA5 explicitly, in UTC, for the given dates', () => {
    const url = new URL(archiveUrl({ lat: 27.39, lon: 79.58 }, '2022-12-01', '2023-03-01'));
    expect(url.searchParams.get('models')).toBe('era5');
    expect(url.searchParams.get('timezone')).toBe('GMT');
    expect(url.searchParams.get('start_date')).toBe('2022-12-01');
    expect(() => archiveUrl({ lat: 1, lon: 1 }, '2022/12/01', '2023-03-01')).toThrow();
  });

  it('parses rows, reports incomplete hours and keeps the grid cell', () => {
    const parsed = parseArchive(response);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toEqual({ ts: '2023-01-16T12:00:00.000Z', tempC: 12.1, rhPct: 60, dewC: 4.4, cloudPct: 5, windKmh: 3.1 });
    expect(parsed.missingHours).toEqual(['2023-01-16T14:00:00.000Z']);
    expect([parsed.gridLat, parsed.gridLon]).toEqual([27.5, 79.5]);
  });

  it('writes the replay CSV format with an optional comment', () => {
    const csv = toHourlyCsv(parseArchive(response).rows, 'ERA5 via Open-Meteo');
    expect(csv.split('\n').slice(0, 3)).toEqual(['# ERA5 via Open-Meteo', 'ts,tempC,rhPct,dewC,cloudPct,windKmh', '2023-01-16T12:00:00.000Z,12.1,60,4.4,5,3.1']);
  });

  it('defines a winter from 1 December to 1 March', () => {
    expect(winterRange(2022)).toEqual({ startDate: '2022-12-01', endDate: '2023-03-01', label: '2022-2023' });
  });
});
