import { describe, expect, it } from 'vitest';
import { MAX_SENSOR_POINTS, buildChartModel, downsample } from '../src/lib/chart-model';
import { SUNRISE, SUNSET, THRESHOLDS, night, prediction, reading } from './fixtures';

const forecast = (hours: { ts: string; tempC: number }[]) => ({ available: hours.length > 0, from: SUNSET, to: SUNRISE, hours });

describe('night chart model', () => {
  it('spans sunset to sunrise with half-hour margins and marks both', () => {
    const m = buildChartModel({ readings: night(60), prediction: prediction(), forecast: undefined, thresholds: THRESHOLDS });
    expect(m.domain).toEqual([Date.parse(SUNSET) - 1_800_000, Date.parse(SUNRISE) + 1_800_000]);
    expect(m.markers.sunsetT).toBe(Date.parse(SUNSET));
    expect(m.markers.sunriseT).toBe(Date.parse(SUNRISE));
  });

  it('draws the predicted extension and a widening band from the newest reading to the minimum', () => {
    const readings = night(270);
    const m = buildChartModel({ readings, prediction: prediction(), forecast: undefined, thresholds: THRESHOLDS });
    const newest = m.sensor.at(-1)!;
    expect(newest.t).toBe(Date.parse(readings.at(-1)!.ts));
    expect(m.predicted).toEqual([newest, { t: Date.parse(SUNRISE), tempC: 1.2 }]);
    expect(m.band[0]!.band).toEqual([newest.tempC, newest.tempC]);
    expect(m.band[1]!.band).toEqual([-0.3, 2.9]);
    expect(m.yDomain[0]).toBeLessThanOrEqual(-1);
  });

  it('draws no prediction for an UNKNOWN run', () => {
    const p = prediction({ risk: 'UNKNOWN', predictedMinC: null, bandLowC: null, bandHighC: null, minAtTs: null });
    const m = buildChartModel({ readings: night(30), prediction: p, forecast: undefined, thresholds: THRESHOLDS });
    expect(m.predicted).toEqual([]);
    expect(m.band).toEqual([]);
    expect(m.summary).not.toContain('Predicted minimum');
  });

  it('leaves flagged sensor faults off the line and counts them', () => {
    const readings = [...night(10), reading('2026-12-18T12:05:30.000Z', 85, ['glitch']), reading('2026-12-18T12:06:30.000Z', 19, ['spike'])];
    const m = buildChartModel({ readings, prediction: prediction(), forecast: undefined, thresholds: THRESHOLDS });
    expect(m.excludedCount).toBe(2);
    expect(m.sensor.some((p) => p.tempC === 85 || p.tempC === 19)).toBe(false);
  });

  it('shows only forecast hours inside the night window, and none when unavailable', () => {
    const hours = [
      { ts: '2026-12-18T06:00:00.000Z', tempC: 20 },
      { ts: '2026-12-18T18:00:00.000Z', tempC: 5 },
    ];
    expect(buildChartModel({ readings: night(5), prediction: prediction(), forecast: forecast(hours), thresholds: THRESHOLDS }).forecast).toEqual([{ t: Date.parse(hours[1]!.ts), tempC: 5 }]);
    const none = buildChartModel({ readings: night(5), prediction: prediction(), forecast: forecast([]), thresholds: THRESHOLDS });
    expect(none.forecast).toEqual([]);
    expect(none.summary).toContain('No forecast');
  });

  it('places 2-hourly ticks on even hours and summarises in IST', () => {
    const m = buildChartModel({ readings: night(270), prediction: prediction(), forecast: undefined, thresholds: THRESHOLDS });
    expect(m.ticks.every((t) => t % 7_200_000 === 0)).toBe(true);
    expect(m.summary).toMatch(/Predicted minimum 1\.2 °C \(likely -0\.3 to 2\.9\) around 6:56 AM/);
  });

  it('downsamples long nights but always keeps the newest reading', () => {
    const readings = night(810);
    const m = buildChartModel({ readings, prediction: null, forecast: undefined, thresholds: THRESHOLDS });
    expect(m.sensor.length).toBeLessThanOrEqual(MAX_SENSOR_POINTS + 1);
    expect(m.sensor.at(-1)!.t).toBe(Date.parse(readings.at(-1)!.ts));
    expect(downsample([1, 2, 3], 10)).toEqual([1, 2, 3]);
  });

  it('handles an empty night without throwing', () => {
    const m = buildChartModel({ readings: [], prediction: null, forecast: undefined, thresholds: THRESHOLDS });
    expect(m.sensor).toEqual([]);
    expect(m.summary).toContain('No readings yet');
  });
});

describe('night chart y axis', () => {
  it('uses even, evenly spaced ticks that cover every series and the thresholds', () => {
    const m = buildChartModel({ readings: night(270), prediction: prediction(), forecast: undefined, thresholds: THRESHOLDS });
    const steps = m.yTicks.slice(1).map((v, i) => v - m.yTicks[i]!);
    expect(new Set(steps).size).toBe(1);
    expect(m.yTicks.every((v) => v % 2 === 0)).toBe(true);
    expect(m.yDomain[0]).toBeLessThanOrEqual(-0.3);
    expect(m.yDomain[1]).toBeGreaterThanOrEqual(13);
  });
});
