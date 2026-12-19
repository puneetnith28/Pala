import type { RiskLevel } from '../types';
import type { CropThreshold } from './thresholds';
import { HOUR_MS } from './types';

/**
 * Confirms risk levels across prediction runs (the ONLY hysteresis layer; delivery consumes the
 * confirmed level as-is). A new level is confirmed after `confirmRuns` consecutive runs agree.
 * A downgrade from a warning additionally needs the predicted minimum to be clearly above the
 * threshold being left behind: above dangerC + margin to leave DANGER, above watchC + margin to
 * clear to GREEN. So a minimum hovering just above a line keeps the warning instead of sending
 * "stand down" and "watch" again on every crossing. Alternating (flapping) inputs never confirm.
 */

export interface RiskTrackerState {
  confirmed: RiskLevel;
  pending?: RiskLevel;
  pendingCount: number;
}

export interface RiskTrackerOptions {
  confirmRuns: number;
  /** A downgrade needs predictedMin above the threshold being left (dangerC or watchC) plus this margin (C). */
  downgradeMarginC: number;
}

export const DEFAULT_RISK_TRACKER: RiskTrackerOptions = { confirmRuns: 2, downgradeMarginC: 0.5 };
export const INITIAL_RISK_STATE: RiskTrackerState = Object.freeze({ confirmed: 'UNKNOWN', pendingCount: 0 });

export interface RiskObservation {
  risk: RiskLevel;
  predictedMinC: number | null;
}

export function updateRiskTracker(
  state: RiskTrackerState | undefined,
  obs: RiskObservation,
  t: CropThreshold,
  opts: RiskTrackerOptions = DEFAULT_RISK_TRACKER,
): { state: RiskTrackerState; changed: boolean } {
  const current = state ?? INITIAL_RISK_STATE;
  if (obs.risk === current.confirmed) return { state: { confirmed: current.confirmed, pendingCount: 0 }, changed: false };

  if (isDowngradeFromWarning(current.confirmed, obs.risk)) {
    const lineLeft = obs.risk === 'GREEN' ? t.watchC : t.dangerC;
    const clearlyBetter = obs.predictedMinC !== null && obs.predictedMinC > lineLeft + opts.downgradeMarginC;
    if (!clearlyBetter) return { state: { confirmed: current.confirmed, pendingCount: 0 }, changed: false };
  }

  const count = current.pending === obs.risk ? current.pendingCount + 1 : 1;
  if (count >= opts.confirmRuns) return { state: { confirmed: obs.risk, pendingCount: 0 }, changed: true };
  return { state: { confirmed: current.confirmed, pending: obs.risk, pendingCount: count }, changed: false };
}

const WARNING_RANK: Partial<Record<RiskLevel, number>> = { GREEN: 0, WATCH: 1, DANGER: 2 };

/** True when a confirmed WATCH or DANGER would move down to a lower known level. */
function isDowngradeFromWarning(confirmed: RiskLevel, observed: RiskLevel): boolean {
  const from = WARNING_RANK[confirmed];
  const to = WARNING_RANK[observed];
  return from !== undefined && to !== undefined && from > 0 && to < from;
}

/** Hours from now until the expected minimum (never negative), for "about N hours from now". */
export function hoursToMinimum(nowTs: string, minAtTs: string | null): number | null {
  if (!minAtTs) return null;
  return Math.max(0, Math.round(((Date.parse(minAtTs) - Date.parse(nowTs)) / HOUR_MS) * 10) / 10);
}

/** Stable key for de-duplicating alerts: one alert per field, night and confirmed level. */
export function alertDedupKey(fieldId: string, eveningIst: string, confirmed: RiskLevel): string {
  return `${fieldId}|${eveningIst}|${confirmed}`;
}
