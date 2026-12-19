import { describe, expect, it } from 'vitest';
import type { RiskLevel } from '../src/types';
import { thresholdsFor } from '../src/model/thresholds';
import { type RiskTrackerState, alertDedupKey, hoursToMinimum, updateRiskTracker } from '../src/model/risk-tracker';

const potato = thresholdsFor('potato');

/** Runs a sequence of (risk, predictedMin) observations and returns the confirmed level after each. */
function run(seq: [RiskLevel, number | null][], start?: RiskTrackerState): RiskLevel[] {
  let state = start;
  return seq.map(([risk, predictedMinC]) => {
    state = updateRiskTracker(state, { risk, predictedMinC }, potato).state;
    return state.confirmed;
  });
}

describe('updateRiskTracker', () => {
  it('rise: confirms a new level only after two consecutive runs', () => {
    expect(run([['GREEN', 8], ['GREEN', 8], ['WATCH', 3.5], ['WATCH', 3.4], ['DANGER', 1.5], ['DANGER', 1.2]])).toEqual([
      'UNKNOWN', 'GREEN', 'GREEN', 'WATCH', 'WATCH', 'DANGER',
    ]);
  });

  it('hold: a single dip back does not downgrade DANGER', () => {
    const danger: RiskTrackerState = { confirmed: 'DANGER', pendingCount: 0 };
    expect(run([['WATCH', 2.3], ['DANGER', 1.8], ['WATCH', 2.4]], danger)).toEqual(['DANGER', 'DANGER', 'DANGER']);
  });

  it('fall: needs a clear improvement above the DANGER threshold to downgrade', () => {
    const danger: RiskTrackerState = { confirmed: 'DANGER', pendingCount: 0 };
    expect(run([['WATCH', 2.4], ['WATCH', 2.4]], danger)).toEqual(['DANGER', 'DANGER']); // within the 0.5 C margin
    expect(run([['WATCH', 3.0], ['WATCH', 3.1]], danger)).toEqual(['DANGER', 'WATCH']);
  });

  it('flapping inputs never confirm and cause no alert spam', () => {
    const levels = run([['GREEN', 6], ['GREEN', 6], ['WATCH', 3.9], ['GREEN', 4.1], ['WATCH', 3.9], ['GREEN', 4.1], ['WATCH', 3.9]]);
    expect(levels.slice(1)).toEqual(['GREEN', 'GREEN', 'GREEN', 'GREEN', 'GREEN', 'GREEN']);
  });

  it('reports a change only when the confirmed level moves', () => {
    const a = updateRiskTracker(undefined, { risk: 'WATCH', predictedMinC: 3.5 }, potato);
    const b = updateRiskTracker(a.state, { risk: 'WATCH', predictedMinC: 3.4 }, potato);
    const c = updateRiskTracker(b.state, { risk: 'WATCH', predictedMinC: 3.3 }, potato);
    expect([a.changed, b.changed, c.changed]).toEqual([false, true, false]);
  });
});

describe('timing and de-duplication', () => {
  it('computes hours to the minimum, never negative', () => {
    expect(hoursToMinimum('2017-01-11T20:00:00Z', '2017-01-12T01:30:00Z')).toBe(5.5);
    expect(hoursToMinimum('2017-01-12T02:00:00Z', '2017-01-12T01:30:00Z')).toBe(0);
    expect(hoursToMinimum('2017-01-12T02:00:00Z', null)).toBeNull();
  });

  it('keys alerts by field, night and confirmed level', () => {
    expect(alertDedupKey('field-1', '2017-01-11', 'DANGER')).toBe('field-1|2017-01-11|DANGER');
  });
});
