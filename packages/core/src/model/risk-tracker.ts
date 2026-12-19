import type { RiskLevel } from '../types';
import type { CropThreshold } from './thresholds';
import { HOUR_MS } from './types';

/**
 * Confirms risk levels across prediction runs (the ONLY hysteresis layer; delivery consumes the
 * confirmed level as-is). A new level is confirmed after `confirmRuns` consecutive runs agree;
 * a downgrade from DANGER additionally needs the predicted minimum to be clearly above the
 * DANGER threshold. Alternating (flapping) inputs never confirm.
 */

export interface RiskTrackerState {
  confirmed: RiskLevel;
  pending?: RiskLevel;
  pendingCount: number;
}

export interface RiskTrackerOptions {
  confirmRuns: number;
  /** A DANGER downgrade needs predictedMin > dangerC + this margin (C). */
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

  const leavingDanger = current.confirmed === 'DANGER' && obs.risk !== 'UNKNOWN';
  const clearlyBetter = obs.predictedMinC !== null && obs.predictedMinC > t.dangerC + opts.downgradeMarginC;
  if (leavingDanger && !clearlyBetter) return { state: { confirmed: 'DANGER', pendingCount: 0 }, changed: false };

  const count = current.pending === obs.risk ? current.pendingCount + 1 : 1;
  if (count >= opts.confirmRuns) return { state: { confirmed: obs.risk, pendingCount: 0 }, changed: true };
  return { state: { confirmed: current.confirmed, pending: obs.risk, pendingCount: count }, changed: false };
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
