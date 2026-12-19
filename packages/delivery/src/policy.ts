import type { RiskLevel } from '@pala/core';

/**
 * Notification policy: decides whether a prediction run should message the farmer.
 * It consumes the CONFIRMED risk level from the prediction engine's risk tracker and adds no
 * second confirmation layer (that would delay alerts by another run or more).
 *
 * States per field and night: IDLE -> WATCH -> DANGER -> RESOLVED.
 * - first alert when the confirmed level becomes WATCH or DANGER;
 * - escalation (WATCH -> DANGER) is sent immediately, even inside the cooldown;
 * - an update when the predicted minimum is more than `updateDeltaC` colder than the coldest
 *   minimum already announced at this level tonight (outside the cooldown). Worse news only: a
 *   warmer minimum at the same level changes no action, and better news arrives as a
 *   de-escalation once the risk tracker confirms a lower level;
 * - a de-escalation message (DANGER -> WATCH, or a warning -> GREEN) outside the cooldown;
 * - an all-clear after sunrise if any warning was sent that night;
 * - never the same message twice (same night, kind, level and rounded minimum).
 */

export type MessageKind = 'alert' | 'escalation' | 'update' | 'de-escalation' | 'all-clear';

export interface PolicyConfig {
  cooldownMin: number;
  updateDeltaC: number;
}

export const DEFAULT_POLICY: PolicyConfig = { cooldownMin: 45, updateDeltaC: 1.0 };

export interface LastMessage {
  evening: string;
  kind: MessageKind;
  severity: RiskLevel;
  predictedMinC: number | null;
  sentTs: string;
}

export interface PolicyInput {
  evening: string;
  nowTs: string;
  sunriseTs: string;
  confirmedRisk: RiskLevel;
  predictedMinC: number | null;
  /** Last message sent for this field (any night), from the alert history. */
  last?: LastMessage;
  /**
   * Coldest predicted minimum already announced tonight at the current level; defaults to the
   * last message's minimum.
   */
  coldestAnnouncedC?: number | null;
  /** Whether any WATCH/DANGER message was sent this night. */
  warnedTonight: boolean;
}

export type Decision = { send: true; kind: MessageKind; reason: string } | { send: false; reason: string };

const RANK: Record<RiskLevel, number> = { UNKNOWN: 0, GREEN: 0, WATCH: 1, DANGER: 2 };
const isWarning = (r: RiskLevel) => r === 'WATCH' || r === 'DANGER';

export function decideNotification(i: PolicyInput, cfg: PolicyConfig = DEFAULT_POLICY): Decision {
  const last = i.last?.evening === i.evening ? i.last : undefined;
  const minutesSinceLast = last ? (Date.parse(i.nowTs) - Date.parse(last.sentTs)) / 60_000 : Number.POSITIVE_INFINITY;
  const inCooldown = minutesSinceLast < cfg.cooldownMin;

  if (Date.parse(i.nowTs) >= Date.parse(i.sunriseTs)) {
    if (i.warnedTonight && last?.kind !== 'all-clear') return { send: true, kind: 'all-clear', reason: 'sunrise passed after a warning' };
    return { send: false, reason: 'after sunrise: nothing to send' };
  }
  if (i.confirmedRisk === 'UNKNOWN') return { send: false, reason: 'risk unknown: no message' };

  const lastRank = last ? RANK[last.severity] : 0;
  const nowRank = RANK[i.confirmedRisk];

  if (nowRank > lastRank) {
    if (!last || !isWarning(last.severity)) return { send: true, kind: 'alert', reason: `confirmed ${i.confirmedRisk}` };
    return { send: true, kind: 'escalation', reason: `escalated ${last.severity} -> ${i.confirmedRisk}` };
  }
  if (nowRank < lastRank) {
    if (inCooldown) return { send: false, reason: 'de-escalation held: inside cooldown' };
    return { send: true, kind: 'de-escalation', reason: `de-escalated ${last!.severity} -> ${i.confirmedRisk}` };
  }
  if (!isWarning(i.confirmedRisk)) return { send: false, reason: 'no warning: no message' };
  const reference = i.coldestAnnouncedC ?? last?.predictedMinC ?? null;
  const colder = last !== undefined && i.predictedMinC !== null && reference !== null && reference - i.predictedMinC > cfg.updateDeltaC;
  if (colder && !inCooldown) return { send: true, kind: 'update', reason: `minimum more than ${cfg.updateDeltaC} C colder than announced` };
  if (colder) return { send: false, reason: 'update held: inside cooldown' };
  return { send: false, reason: 'unchanged: no repeat message' };
}
