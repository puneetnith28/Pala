import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/lib/api';
import { pageState, sectionState } from '../src/lib/page-state';
import { prediction, reading } from './fixtures';

const NOW = Date.parse('2026-12-18T16:00:00.000Z');
const fresh = { ...reading('2026-12-18T15:59:00.000Z', 3), receivedAt: '2026-12-18T15:59:30.000Z' };
const base = { statusLoaded: true, errors: [], readings: [fresh], prediction: prediction(), health: undefined, nowMs: NOW };

describe('Tonight page states', () => {
  it('is ready with no banners when data is fresh', () => {
    expect(pageState(base)).toEqual({ mode: 'ready', banners: [] });
  });

  it('is loading before the first answer, and unreachable if the API cannot be reached', () => {
    expect(pageState({ ...base, statusLoaded: false, readings: undefined, prediction: undefined }).mode).toBe('loading');
    const down = pageState({ ...base, statusLoaded: false, readings: undefined, prediction: undefined, errors: [new ApiError(502, 'Pala API unreachable')] });
    expect(down).toEqual({ mode: 'unreachable', banners: [{ kind: 'api-down' }] });
  });

  it('keeps the last data on screen with an API-down banner when polling fails later', () => {
    const s = pageState({ ...base, errors: [new ApiError(0, 'network error')] });
    expect(s.mode).toBe('ready');
    expect(s.banners).toContainEqual({ kind: 'api-down' });
  });

  it('waits for the first reading when the API answers with nothing', () => {
    expect(pageState({ ...base, readings: [], prediction: null }).mode).toBe('waiting');
  });

  it('flags readings older than five minutes, or a device the API marks stale', () => {
    const old = { ...fresh, receivedAt: '2026-12-18T15:52:00.000Z' };
    expect(pageState({ ...base, readings: [old] }).banners).toEqual([{ kind: 'stale', minutes: 8, lastTs: fresh.ts }]);
    expect(pageState({ ...base, health: { deviceId: 'd', status: 'stale' } }).banners[0]).toMatchObject({ kind: 'stale' });
  });

  it("shows the engine's degraded reasons", () => {
    const p = prediction({ degraded: true, reasons: ['cooling fit', 'degraded: no forecast'] });
    expect(pageState({ ...base, prediction: p }).banners).toEqual([{ kind: 'degraded', reasons: ['no forecast'] }]);
  });

  it('reports a schema drift or server error distinctly from an outage', () => {
    expect(pageState({ ...base, errors: [new ApiError(422, 'unexpected response')] }).banners).toEqual([{ kind: 'bad-response' }]);
    expect(pageState({ ...base, errors: [new ApiError(404, 'none'), undefined] }).banners).toEqual([]);
  });
});

describe('optional section state (Why page)', () => {
  it('is loading while the answer has not arrived, so the page does not claim there is nothing', () => {
    expect(sectionState(undefined, undefined)).toBe('loading');
  });

  it('is empty only when the API answered with nothing', () => {
    expect(sectionState(null, undefined)).toBe('empty');
  });

  it('is ready when data arrived, and empty rather than loading when the request failed', () => {
    expect(sectionState(prediction(), undefined)).toBe('ready');
    expect(sectionState(undefined, new ApiError(502, 'Pala API unreachable'))).toBe('empty');
  });
});
