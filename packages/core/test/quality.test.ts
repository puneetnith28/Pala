import { describe, expect, it } from 'vitest';
import { checkHourlySeries } from '../src/data/quality';
import type { HourlyWeather } from '../src/weather/archive';

const h = (hour: number, over: Partial<HourlyWeather> = {}): HourlyWeather => ({
  ts: new Date(Date.parse('2023-01-16T00:00:00Z') + hour * 3_600_000).toISOString(),
  tempC: 10,
  rhPct: 70,
  dewC: 5,
  cloudPct: 10,
  windKmh: 5,
  ...over,
});

describe('checkHourlySeries', () => {
  it('passes a clean series', () => {
    expect(checkHourlySeries([h(0), h(1), h(2)])).toEqual({ hours: 3, critical: 0, warnings: 0, issues: [] });
  });

  it('reports gaps and duplicates as critical', () => {
    const r = checkHourlySeries([h(0), h(0), h(3)]);
    expect(r.critical).toBe(2);
    expect(r.issues.map((i) => i.kind).sort()).toEqual(['duplicate', 'gap']);
    expect(r.issues.find((i) => i.kind === 'gap')!.detail).toMatch(/2 missing/);
  });

  it('reports impossible values as critical', () => {
    const r = checkHourlySeries([h(0, { tempC: 70 }), h(1, { rhPct: 120 }), h(2, { windKmh: -1 }), h(3, { cloudPct: 101 })]);
    expect(r.critical).toBe(4);
  });

  it('reports implausible jumps and dew above air as warnings', () => {
    const r = checkHourlySeries([h(0, { tempC: 2, dewC: 0 }), h(1, { tempC: 12 }), h(2, { dewC: 13, tempC: 12 })]);
    expect(r).toMatchObject({ critical: 0, warnings: 2 });
  });
});
