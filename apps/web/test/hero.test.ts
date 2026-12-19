import { describe, expect, it } from 'vitest';
import { alertForNight, buildHero } from '../src/lib/hero';
import { ADVISORIES, alert, prediction } from './fixtures';

const details = (confirmedRisk: 'GREEN' | 'WATCH' | 'DANGER' | 'UNKNOWN', b1: number | null = 4.1) => ({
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

describe('alerts for the night', () => {
  it("keeps only the prediction's night, newest first", async () => {
    const { alertsForNight } = await import('../src/lib/hero');
    const list = [alert({ ts: '2026-12-18T17:00:00.000Z' }), alert({ ts: '2026-12-18T16:00:00.000Z' }), alert({ ts: '2026-12-17T16:00:00.000Z', evening: '2026-12-17' })];
    expect(alertsForNight(list, prediction()).map((a) => a.ts)).toEqual(['2026-12-18T17:00:00.000Z', '2026-12-18T16:00:00.000Z']);
  });
});

describe('morning after a warned night', () => {
  it("still shows the previous night's all-clear when the newest prediction is for the coming evening", async () => {
    const { alertsForNight } = await import('../src/lib/hero');
    const morning = prediction({
      predictedAtTs: '2026-12-19T03:00:00.000Z',
      risk: 'UNKNOWN',
      predictedMinC: null,
      bandLowC: null,
      bandHighC: null,
      minAtTs: null,
      inputs: { ...prediction().inputs, sunsetTs: '2026-12-19T11:51:00.000Z', sunriseTs: '2026-12-20T01:27:00.000Z' },
    });
    const list = [alert({ ts: '2026-12-19T01:30:00.000Z', kind: 'all-clear', severity: 'GREEN' }), alert({ ts: '2026-12-18T16:00:00.000Z' })];
    expect(alertsForNight(list, morning).map((a) => a.kind)).toEqual(['all-clear', undefined]);
    const muchLater = prediction({ ...morning, predictedAtTs: '2026-12-19T16:00:00.000Z' });
    expect(alertsForNight(list, muchLater)).toEqual([]);
  });
});

describe('first run of a night', () => {
  it('shows the run estimate as provisional instead of UNKNOWN, and not as rising', () => {
    const p = prediction({ risk: 'GREEN', predictedMinC: 9.5, bandLowC: 7.9, bandHighC: 11.1, details: { ...details('GREEN'), confirmedRisk: 'UNKNOWN' } });
    const h = buildHero({ prediction: p, alerts: [], advisories: ADVISORIES });
    expect(h).toMatchObject({ risk: 'GREEN', provisional: true, rising: false, minC: 9.5 });
  });
});
