import { describe, expect, it } from 'vitest';
import { addDays, istDate, nightWindow, sunTimes } from '../src/sun';

const FARRUKHABAD = { lat: 27.39, lon: 79.58 };
const minutesApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 60_000;

/**
 * Reference values: Open-Meteo daily sunrise/sunset (independent calculation) for the same
 * coordinates, retrieved 19 December 2026, minute precision.
 */
describe('sunTimes', () => {
  it('matches the published reference for 16 January 2023 within two minutes', () => {
    const t = sunTimes('2023-01-16', FARRUKHABAD.lat, FARRUKHABAD.lon);
    expect(minutesApart(t.sunriseUtc, '2023-01-16T01:33:00Z')).toBeLessThan(2);
    expect(minutesApart(t.sunsetUtc, '2023-01-16T12:09:00Z')).toBeLessThan(2);
    expect(t.sunsetIst).toBe('2023-01-16 17:39');
  });

  it('matches the published reference for the winter solstice, 21 December 2024', () => {
    const t = sunTimes('2024-12-21', FARRUKHABAD.lat, FARRUKHABAD.lon);
    expect(minutesApart(t.sunriseUtc, '2024-12-21T01:27:00Z')).toBeLessThan(2);
    expect(minutesApart(t.sunsetUtc, '2024-12-21T11:52:00Z')).toBeLessThan(2);
  });

  it('rejects malformed dates', () => {
    expect(() => sunTimes('16/01/2023', 27, 79)).toThrow(RangeError);
  });
});

describe('nightWindow', () => {
  it('spans sunset on the evening to sunrise the next IST morning', () => {
    const n = nightWindow('2023-01-16', FARRUKHABAD.lat, FARRUKHABAD.lon);
    expect(minutesApart(n.sunsetTs, '2023-01-16T12:09:00Z')).toBeLessThan(2);
    expect(minutesApart(n.sunriseTs, '2023-01-17T01:33:00Z')).toBeLessThan(2);
    expect(n.lengthHours).toBeGreaterThan(13);
    expect(n.lengthHours).toBeLessThan(14);
  });
});

describe('date helpers', () => {
  it('adds days across month and year boundaries', () => {
    expect(addDays('2024-12-31', 1)).toBe('2025-01-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
  });

  it('gives the IST civil date of a UTC instant', () => {
    expect(istDate('2023-01-16T18:29:00Z')).toBe('2023-01-16');
    expect(istDate('2023-01-16T18:30:00Z')).toBe('2023-01-17');
  });
});
