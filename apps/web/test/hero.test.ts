import { describe, expect, it } from 'vitest';
import { alertForNight, buildHero } from '../src/lib/hero';
import { ADVISORIES, alert, prediction } from './fixtures';

const details = (confirmedRisk: 'GREEN' | 'WATCH' | 'DANGER', b1: number | null = 4.1) => ({
  estimates: [
    { modelId: 'M3', minC: 1.2 },
    { modelId: 'B1', minC: b1 },
  ],
  weightM2: 0.4,
  gate: 'clear-calm',
  observedMinC: 3,
  hoursToMin: 4,
  confirmedRisk,
  thresholdsVerified: false,
});

describe('Tonight hero model', () => {
  it('shows the confirmed risk with minimum, range, time and the forecast comparison', () => {
    const h = buildHero({ prediction: prediction({ details: details('DANGER') }), alerts: [alert()], advisories: ADVISORIES });
    expect(h).toMatchObject({ risk: 'DANGER', rising: false, minC: 1.2, lowC: -0.3, highC: 2.9, forecastMinC: 4.1 });
    expect(h.actions).toEqual([
      { id: 'potato-smoke', hi: ADVISORIES[0]!.actionHi, en: ADVISORIES[0]!.actionEn, source: { label: 'ICAR-CRIDA, Agromet Advisory', url: 'https://example.org/advisory' }, humanReviewed: false },
    ]);
  });

  it('notes a rising risk that is not confirmed yet', () => {
    const h = buildHero({ prediction: prediction({ risk: 'DANGER', details: details('WATCH') }), alerts: [], advisories: ADVISORIES });
    expect(h.risk).toBe('WATCH');
    expect(h.rising).toBe(true);
  });

  it('hides the forecast comparison when no real forecast fed the run', () => {
    const p = prediction({ details: details('DANGER'), inputs: { ...prediction().inputs, forecastAvailable: false } });
    expect(buildHero({ prediction: p, alerts: [], advisories: ADVISORIES }).forecastMinC).toBeNull();
  });

  it('lists no actions on a green night, even if an earlier alert had some', () => {
    const h = buildHero({ prediction: prediction({ risk: 'GREEN', details: details('GREEN') }), alerts: [alert()], advisories: ADVISORIES });
    expect(h.risk).toBe('GREEN');
    expect(h.actions).toEqual([]);
  });

  it('reads UNKNOWN with reasons when the engine cannot estimate', () => {
    const p = prediction({ risk: 'UNKNOWN', predictedMinC: null, bandLowC: null, bandHighC: null, minAtTs: null, reasons: ['probe offline for more than 1 h'] });
    const h = buildHero({ prediction: p, alerts: [alert()], advisories: ADVISORIES });
    expect(h).toMatchObject({ risk: 'UNKNOWN', minC: null, reasons: ['probe offline for more than 1 h'], actions: [] });
  });

  it('is UNKNOWN with no prediction yet', () => {
    expect(buildHero({ prediction: null, alerts: [], advisories: [] }).risk).toBe('UNKNOWN');
  });

  it("ignores another night's alert and unknown advisory ids", () => {
    expect(alertForNight([alert({ evening: '2026-12-17' })], prediction())).toBeUndefined();
    const h = buildHero({ prediction: prediction({ details: details('DANGER') }), alerts: [alert({ advisoryIds: ['missing'] })], advisories: ADVISORIES });
    expect(h.actions).toEqual([]);
  });
});
