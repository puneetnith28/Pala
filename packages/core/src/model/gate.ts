import { DEFAULT_RADIATION_THRESHOLDS, type RadiationThresholds } from '../data/nights';
import type { RiskLevel } from '../types';
import type { CropThreshold } from './thresholds';
import type { ContextForecastHour } from './types';

/**
 * Radiation-frost gate. FAO describes radiation frost as forming on clear, calm nights; cloud and
 * wind keep the air mixed and warmer. When the rest of the night is forecast cloudy or windy the
 * engine caps DANGER at WATCH, but never against evidence: a probe reading already at or below
 * the DANGER threshold keeps DANGER.
 */

export type GateStatus = 'radiation-like' | 'cloudy' | 'windy' | 'cloudy-and-windy' | 'unknown';

export interface GateResult {
  status: GateStatus;
  meanCloudPct?: number;
  meanWindKmh?: number;
}

export function radiationGate(
  forecast: readonly ContextForecastHour[] | undefined,
  nowTs: string,
  sunriseTs: string,
  thresholds: RadiationThresholds = DEFAULT_RADIATION_THRESHOLDS,
): GateResult {
  const now = Date.parse(nowTs);
  const sunrise = Date.parse(sunriseTs);
  const rest = (forecast ?? []).filter((h) => Date.parse(h.ts) >= now - 1_800_000 && Date.parse(h.ts) <= sunrise);
  const clouds = rest.map((h) => h.cloudPct).filter((v): v is number => v !== undefined);
  const winds = rest.map((h) => h.windKmh).filter((v): v is number => v !== undefined);
  if (clouds.length === 0 || winds.length === 0) return { status: 'unknown' };
  const meanCloudPct = clouds.reduce((a, b) => a + b, 0) / clouds.length;
  const meanWindKmh = winds.reduce((a, b) => a + b, 0) / winds.length;
  const cloudy = meanCloudPct > thresholds.clearMaxCloudPct;
  const windy = meanWindKmh > thresholds.calmMaxWindKmh;
  const status: GateStatus = cloudy && windy ? 'cloudy-and-windy' : cloudy ? 'cloudy' : windy ? 'windy' : 'radiation-like';
  return { status, meanCloudPct, meanWindKmh };
}

export function gateReason(g: GateResult): string {
  switch (g.status) {
    case 'radiation-like':
      return `clear sky and calm wind forecast (cloud ${g.meanCloudPct!.toFixed(0)}%, wind ${g.meanWindKmh!.toFixed(1)} km/h): radiation frost possible`;
    case 'cloudy':
      return `cloud forecast (${g.meanCloudPct!.toFixed(0)}%) limits night-time cooling`;
    case 'windy':
      return `wind forecast (${g.meanWindKmh!.toFixed(1)} km/h) keeps the air mixed`;
    case 'cloudy-and-windy':
      return 'cloud and wind forecast limit night-time cooling';
    case 'unknown':
      return 'no cloud or wind forecast: radiation-frost conditions unknown';
  }
}

/** Applies the gate to an instantaneous risk level. */
export function applyGate(risk: RiskLevel, gate: GateResult, observedMinC: number | undefined, t: CropThreshold): { risk: RiskLevel; capped: boolean } {
  const conditionsAgainstFrost = gate.status !== 'radiation-like' && gate.status !== 'unknown';
  const measuredDanger = observedMinC !== undefined && observedMinC <= t.dangerC;
  if (risk === 'DANGER' && conditionsAgainstFrost && !measuredDanger) return { risk: 'WATCH', capped: true };
  return { risk, capped: false };
}
