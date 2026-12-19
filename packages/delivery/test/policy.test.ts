import { describe, expect, it } from 'vitest';
import type { RiskLevel } from '@pala/core';
import { type LastMessage, type PolicyInput, decideNotification } from '../src/policy';

const EVENING = '2026-12-19';
const SUNRISE = '2026-12-20T01:40:00.000Z';
const at = (hhmm: string) => `2026-12-19T${hhmm}:00.000Z`;
const input = (over: Partial<PolicyInput>): PolicyInput => ({ evening: EVENING, nowTs: at('15:00'), sunriseTs: SUNRISE, confirmedRisk: 'GREEN', predictedMinC: 6, warnedTonight: false, ...over });
const sent = (severity: RiskLevel, ts: string, predictedMinC: number, kind: LastMessage['kind'] = 'alert'): LastMessage => ({ evening: EVENING, kind, severity, predictedMinC, sentTs: ts });

describe('decideNotification', () => {
  it('stays quiet on GREEN and UNKNOWN nights', () => {
    expect(decideNotification(input({})).send).toBe(false);
    expect(decideNotification(input({ confirmedRisk: 'UNKNOWN' })).send).toBe(false);
  });

  it('sends a first alert when the confirmed level becomes WATCH or DANGER', () => {
    expect(decideNotification(input({ confirmedRisk: 'WATCH', predictedMinC: 3.5 }))).toMatchObject({ send: true, kind: 'alert' });
    expect(decideNotification(input({ confirmedRisk: 'DANGER', predictedMinC: 1 }))).toMatchObject({ send: true, kind: 'alert' });
  });

  it('never repeats an unchanged message (spam)', () => {
    expect(decideNotification(input({ confirmedRisk: 'WATCH', predictedMinC: 3.4, last: sent('WATCH', at('14:00'), 3.5) }))).toMatchObject({ send: false });
  });

  it('escalates immediately, even inside the cooldown', () => {
    expect(decideNotification(input({ confirmedRisk: 'DANGER', predictedMinC: 1.5, last: sent('WATCH', at('14:50'), 3) }))).toMatchObject({ send: true, kind: 'escalation' });
  });

  it('sends an update when the minimum moves by more than 1 C, but not inside the cooldown', () => {
    expect(decideNotification(input({ confirmedRisk: 'DANGER', predictedMinC: 0.2, nowTs: at('15:00'), last: sent('DANGER', at('14:30'), 1.5) }))).toMatchObject({ send: false });
    expect(decideNotification(input({ confirmedRisk: 'DANGER', predictedMinC: 0.2, nowTs: at('15:30'), last: sent('DANGER', at('14:30'), 1.5) }))).toMatchObject({ send: true, kind: 'update' });
  });

  it('sends updates for worse news only: a warmer minimum at the same level is not news', () => {
    // A minimum swinging 3.15 -> 4.3 -> 3.13 -> 4.21 C at WATCH (the coldest ERA5 replay night).
    expect(decideNotification(input({ confirmedRisk: 'WATCH', predictedMinC: 4.3, nowTs: at('15:30'), last: sent('WATCH', at('14:00'), 3.15), coldestAnnouncedC: 3.15 })).send).toBe(false);
    expect(decideNotification(input({ confirmedRisk: 'WATCH', predictedMinC: 3.13, nowTs: at('17:00'), last: sent('WATCH', at('14:00'), 3.15), coldestAnnouncedC: 3.15 })).send).toBe(false);
  });

  it('measures colder news against the coldest minimum already announced at this level', () => {
    // The last message quoted 3.9 C, but 2.4 C was announced earlier: 2.6 C is no worse than that.
    expect(decideNotification(input({ confirmedRisk: 'WATCH', predictedMinC: 2.6, nowTs: at('17:00'), last: sent('WATCH', at('15:00'), 3.9, 'update'), coldestAnnouncedC: 2.4 })).send).toBe(false);
    expect(decideNotification(input({ confirmedRisk: 'WATCH', predictedMinC: 2.2, nowTs: at('17:00'), last: sent('WATCH', at('15:00'), 3.4, 'update'), coldestAnnouncedC: 3.4 }))).toMatchObject({ send: true, kind: 'update' });
  });

  it('de-escalates only outside the cooldown', () => {
    expect(decideNotification(input({ confirmedRisk: 'WATCH', predictedMinC: 3, nowTs: at('15:00'), last: sent('DANGER', at('14:40'), 1.5) })).send).toBe(false);
    expect(decideNotification(input({ confirmedRisk: 'WATCH', predictedMinC: 3, nowTs: at('15:30'), last: sent('DANGER', at('14:40'), 1.5) }))).toMatchObject({ send: true, kind: 'de-escalation' });
  });

  it('sends one all-clear after sunrise when a warning was sent that night', () => {
    const after = '2026-12-20T02:00:00.000Z';
    expect(decideNotification(input({ nowTs: after, warnedTonight: true, last: sent('DANGER', at('20:00'), 1) }))).toMatchObject({ send: true, kind: 'all-clear' });
    expect(decideNotification(input({ nowTs: after, warnedTonight: true, last: sent('GREEN', '2026-12-20T01:50:00.000Z', 1, 'all-clear') })).send).toBe(false);
    expect(decideNotification(input({ nowTs: after, warnedTonight: false })).send).toBe(false);
  });

  it('treats a new night as a fresh start', () => {
    const yesterday: LastMessage = { ...sent('DANGER', '2026-12-18T20:00:00.000Z', 1), evening: '2026-12-18' };
    expect(decideNotification(input({ confirmedRisk: 'DANGER', predictedMinC: 1, last: yesterday }))).toMatchObject({ send: true, kind: 'alert' });
  });
});
