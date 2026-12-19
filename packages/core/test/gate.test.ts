import { describe, expect, it } from 'vitest';
import { applyGate, gateReason, radiationGate } from '../src/model/gate';
import { thresholdsFor } from '../src/model/thresholds';

const NOW = '2017-01-11T14:00:00.000Z';
const SUNRISE = '2017-01-12T01:40:00.000Z';
const potato = thresholdsFor('potato');
const hours = (cloudPct: number, windKmh: number) =>
  Array.from({ length: 12 }, (_, i) => ({ ts: new Date(Date.parse(NOW) + i * 3_600_000).toISOString(), tempC: 5, cloudPct, windKmh }));

describe('radiationGate', () => {
  it('classifies clear-calm, cloudy, windy and unknown conditions', () => {
    expect(radiationGate(hours(5, 3), NOW, SUNRISE).status).toBe('radiation-like');
    expect(radiationGate(hours(80, 3), NOW, SUNRISE).status).toBe('cloudy');
    expect(radiationGate(hours(5, 15), NOW, SUNRISE).status).toBe('windy');
    expect(radiationGate(hours(80, 15), NOW, SUNRISE).status).toBe('cloudy-and-windy');
    expect(radiationGate(undefined, NOW, SUNRISE).status).toBe('unknown');
  });

  it('explains itself', () => {
    expect(gateReason(radiationGate(hours(5, 3), NOW, SUNRISE))).toMatch(/clear sky and calm wind/);
    expect(gateReason(radiationGate(hours(80, 3), NOW, SUNRISE))).toMatch(/cloud forecast/);
  });
});

describe('applyGate', () => {
  it('caps DANGER at WATCH on cloudy or windy nights (cloudy-mild, windy-no-frost)', () => {
    expect(applyGate('DANGER', radiationGate(hours(80, 3), NOW, SUNRISE), 6, potato)).toEqual({ risk: 'WATCH', capped: true });
    expect(applyGate('DANGER', radiationGate(hours(5, 15), NOW, SUNRISE), 6, potato)).toEqual({ risk: 'WATCH', capped: true });
  });

  it('never hides a temperature the probe has already measured', () => {
    expect(applyGate('DANGER', radiationGate(hours(80, 15), NOW, SUNRISE), 1.5, potato)).toEqual({ risk: 'DANGER', capped: false });
  });

  it('leaves clear-calm nights, unknown conditions and lower levels unchanged', () => {
    expect(applyGate('DANGER', radiationGate(hours(5, 3), NOW, SUNRISE), 6, potato).risk).toBe('DANGER');
    expect(applyGate('DANGER', radiationGate(undefined, NOW, SUNRISE), 6, potato).risk).toBe('DANGER');
    expect(applyGate('WATCH', radiationGate(hours(80, 3), NOW, SUNRISE), 6, potato).risk).toBe('WATCH');
  });
});
