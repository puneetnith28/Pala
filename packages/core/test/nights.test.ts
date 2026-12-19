import { describe, expect, it } from 'vitest';
import { buildNights, nightsToCsv, parseNightsCsv, summariseNights, winterOf } from '../src/data/nights';
import { nightWindow } from '../src/sun';
import type { HourlyWeather } from '../src/weather/archive';

const LAT = 27.39;
const LON = 79.58;

/** Hourly rows from 2023-01-16T10:00Z to 2023-01-17T04:00Z: temperature falls 1 C/h from 14 C to a 2 C low at 22:00Z, then holds. */
function syntheticHours(overrides: (h: number, row: HourlyWeather) => HourlyWeather = (_h, r) => r): HourlyWeather[] {
  return Array.from({ length: 19 }, (_, h) => {
    const ts = new Date(Date.parse('2023-01-16T10:00:00Z') + h * 3_600_000).toISOString();
    const tempC = Math.max(2, 14 - h);
    return overrides(h, { ts, tempC, rhPct: 60 + h, dewC: 1, cloudPct: 10, windKmh: 4 });
  });
}

describe('buildNights', () => {
  it('computes sunset features by interpolation and the night minimum', () => {
    const { nights, excluded } = buildNights({ rows: syntheticHours(), lat: LAT, lon: LON, firstEvening: '2023-01-16', lastEvening: '2023-01-16' });
    expect(excluded).toEqual([]);
    const n = nights[0]!;
    const w = nightWindow('2023-01-16', LAT, LON);
    const hoursAfter10 = (Date.parse(w.sunsetTs) - Date.parse('2023-01-16T10:00:00Z')) / 3_600_000;
    expect(n.tSunsetC).toBeCloseTo(14 - hoursAfter10, 1);
    expect(n.cooling2hC).toBeCloseTo(2, 1);
    expect(n.tMinC).toBe(2);
    expect(n.tMinTs).toBe('2023-01-16T22:00:00.000Z');
    expect(n.radiationLike).toBe(true);
    expect(n.winter).toBe('2022-2023');
  });

  it('marks cloudy or windy nights as not radiation-like', () => {
    const cloudy = syntheticHours((_h, r) => ({ ...r, cloudPct: 80 }));
    expect(buildNights({ rows: cloudy, lat: LAT, lon: LON, firstEvening: '2023-01-16', lastEvening: '2023-01-16' }).nights[0]!.radiationLike).toBe(false);
  });

  it('excludes a night with a missing hour instead of patching it', () => {
    const gappy = syntheticHours().filter((r) => r.ts !== '2023-01-16T20:00:00.000Z');
    const { nights, excluded } = buildNights({ rows: gappy, lat: LAT, lon: LON, firstEvening: '2023-01-16', lastEvening: '2023-01-16' });
    expect(nights).toEqual([]);
    expect(excluded[0]!.reason).toMatch(/missing/);
  });

  it('is deterministic and round-trips through CSV', () => {
    const a = buildNights({ rows: syntheticHours(), lat: LAT, lon: LON, firstEvening: '2023-01-16', lastEvening: '2023-01-16' }).nights;
    const b = buildNights({ rows: syntheticHours(), lat: LAT, lon: LON, firstEvening: '2023-01-16', lastEvening: '2023-01-16' }).nights;
    expect(nightsToCsv(a)).toBe(nightsToCsv(b));
    expect(parseNightsCsv(nightsToCsv(a))).toEqual(a);
  });
});

describe('summaries and labels', () => {
  it('assigns December evenings to the winter that starts that year', () => {
    expect(winterOf('2022-12-31')).toBe('2022-2023');
    expect(winterOf('2023-01-01')).toBe('2022-2023');
    expect(winterOf('2023-02-28')).toBe('2022-2023');
  });

  it('summarises counts and shares at the 4, 2 and 0 C thresholds', () => {
    const nights = buildNights({ rows: syntheticHours(), lat: LAT, lon: LON, firstEvening: '2023-01-16', lastEvening: '2023-01-16' }).nights;
    const s = summariseNights(nights, 3);
    expect(s).toMatchObject({ nights: 1, excluded: 3, minTempC: 2, countAtOrBelow: { '4': 1, '2': 1, '0': 0 } });
  });
});
