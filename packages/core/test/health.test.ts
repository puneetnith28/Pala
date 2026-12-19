import { describe, expect, it } from 'vitest';
import { deriveQualityFlags, deviceHealth, isLateArrival, isSpike } from '../src/health';

describe('deviceHealth', () => {
  it('reports never-seen before any reading', () => {
    expect(deviceHealth({}, '2026-12-19T12:00:00Z').status).toBe('never-seen');
  });

  it('is ok within five minutes of the last request and stale after', () => {
    const device = { lastReceivedAt: '2026-12-19T12:00:00.000Z', lastSeenTs: '2023-01-16T20:00:00.000Z', fwVersion: '1.0.0' };
    expect(deviceHealth(device, '2026-12-19T12:04:59Z')).toMatchObject({ status: 'ok', secondsSinceReceived: 299 });
    expect(deviceHealth(device, '2026-12-19T12:05:01Z').status).toBe('stale');
  });

  it('judges staleness by wall time, so a historic replay that is still arriving is not stale', () => {
    const replaying = { lastReceivedAt: '2026-12-19T12:00:00Z', lastSeenTs: '2023-01-16T20:00:00Z' };
    expect(deviceHealth(replaying, '2026-12-19T12:00:30Z').status).toBe('ok');
  });

  it('honours a custom stale threshold', () => {
    expect(deviceHealth({ lastReceivedAt: '2026-12-19T12:00:00Z' }, '2026-12-19T12:02:00Z', 1).status).toBe('stale');
  });
});

describe('isLateArrival', () => {
  it('flags readings older than the newest seen by more than the threshold', () => {
    expect(isLateArrival('2026-12-19T15:00:00Z', '2026-12-19T16:30:00Z')).toBe(true);
    expect(isLateArrival('2026-12-19T16:25:00Z', '2026-12-19T16:30:00Z')).toBe(false);
    expect(isLateArrival('2026-12-19T16:31:00Z', '2026-12-19T16:30:00Z')).toBe(false);
    expect(isLateArrival('2026-12-19T15:00:00Z', undefined)).toBe(false);
  });
});

describe('isSpike', () => {
  const prev = { ts: '2026-12-19T15:00:00Z', tempC: 4 };
  it('flags a large jump between close readings', () => {
    expect(isSpike(prev, { ts: '2026-12-19T15:01:00Z', tempC: 10 })).toBe(true);
    expect(isSpike(prev, { ts: '2026-12-19T15:01:00Z', tempC: 4.5 })).toBe(false);
  });
  it('does not compare readings far apart in time', () => {
    expect(isSpike(prev, { ts: '2026-12-19T16:00:00Z', tempC: 10 })).toBe(false);
  });
  it('does nothing without a previous reading', () => {
    expect(isSpike(undefined, prev)).toBe(false);
  });
});

describe('deriveQualityFlags', () => {
  it('merges sender flags with derived spike and late flags without duplicates', () => {
    const flags = deriveQualityFlags({
      existing: ['interpolated', 'spike'],
      reading: { ts: '2026-12-19T15:00:00Z', tempC: 12 },
      previous: { ts: '2026-12-19T14:59:00Z', tempC: 4 },
      newestSeenTs: '2026-12-19T16:00:00Z',
    });
    expect(flags.sort()).toEqual(['interpolated', 'lateArrival', 'spike']);
  });

  it('flags an in-order buffered flush from a real sensor by wall-clock delay', () => {
    const reading = { ts: '2026-12-19T15:00:00Z', tempC: 5 };
    expect(deriveQualityFlags({ existing: [], reading, sensorReceivedAt: '2026-12-19T16:30:00Z' })).toEqual(['lateArrival']);
    expect(deriveQualityFlags({ existing: [], reading, sensorReceivedAt: '2026-12-19T15:00:05Z' })).toEqual([]);
  });
});
