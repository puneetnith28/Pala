import { describe, expect, it } from 'vitest';
import { ageLabel, istClock, istClockHi, istDateLabel, minutesBetween } from '../src/lib/time';

describe('IST display helpers', () => {
  it('formats the 12-hour IST clock regardless of the machine time zone', () => {
    expect(istClock('2026-12-19T15:30:00Z')).toBe('9 PM');
    expect(istClock('2026-12-20T00:10:00Z')).toBe('5:40 AM');
    expect(istClock('2026-12-19T18:30:00Z')).toBe('12 AM');
    expect(istClock('2026-12-19T06:30:00Z')).toBe('12 PM');
  });

  it('adds the Hindi part of day', () => {
    expect(istClockHi('2026-12-20T00:10:00Z')).toBe('सुबह 5:40');
    expect(istClockHi('2026-12-19T15:30:00Z')).toBe('रात 9 बजे');
    expect(istClockHi('2026-12-19T12:00:00Z')).toBe('शाम 5:30');
  });

  it('labels the IST date, which can differ from the UTC date', () => {
    expect(istDateLabel('2026-12-19T19:00:00Z')).toBe('20 Dec 2026');
  });

  it('describes data age', () => {
    expect(minutesBetween('2026-12-19T10:00:00Z', '2026-12-19T10:04:59Z')).toBe(4);
    expect(minutesBetween('2026-12-19T10:05:00Z', '2026-12-19T10:00:00Z')).toBe(0);
    expect(ageLabel(0, 'en')).toBe('just now');
    expect(ageLabel(125, 'en')).toBe('2 h 5 min ago');
    expect(ageLabel(4, 'hi')).toBe('4 मिनट पहले');
  });
});
