import type { AdvisoryView, Alert, Prediction } from './api';

/**
 * What the Tonight hero card says, as a pure function of the latest prediction, the night's
 * latest alert and the advisory table. The card shows the CONFIRMED risk (the one alerts use),
 * and notes when the newest run points higher but is not confirmed yet.
 */

export type Risk = Prediction['risk'];
const ORDER: Record<Risk, number> = { UNKNOWN: -1, GREEN: 0, WATCH: 1, DANGER: 2 };

export interface HeroAction {
  id: string;
  hi: string;
  en: string;
  source?: { label: string; url: string };
  humanReviewed: boolean;
}

export interface HeroModel {
  risk: Risk;
  /** The newest run points to a higher level than the confirmed one. */
  rising: boolean;
  /** No level is confirmed yet tonight; `risk` is this run's first estimate. */
  provisional: boolean;
  minC: number | null;
  lowC: number | null;
  highC: number | null;
  minAtTs: string | null;
  /** The forecast-minimum baseline (B1), only when a real forecast fed this run. */
  forecastMinC: number | null;
  degraded: boolean;
  reasons: string[];
  actions: HeroAction[];
  /** The alert the actions came from (same night only). */
  alert: Alert | undefined;
  predictedAtTs: string | null;
}

const IST_OFFSET_MS = 330 * 60_000;
export const istEvening = (sunsetTs: string) => new Date(Date.parse(sunsetTs) + IST_OFFSET_MS).toISOString().slice(0, 10);

export function confirmedRisk(p: Prediction): Risk {
  return p.details?.confirmedRisk ?? p.risk;
}

/** The newest alert that belongs to the same night as the prediction. */
export function alertForNight(alerts: readonly Alert[], p: Prediction | null | undefined): Alert | undefined {
  if (!p) return alerts[0];
  const evening = istEvening(p.inputs.sunsetTs);
  return alerts.find((a) => a.evening === undefined || a.evening === evening);
}

/** An all-clear stays on screen this long into the morning, after the night has rolled over. */
const ALL_CLEAR_VISIBLE_MS = 12 * 3_600_000;

/**
 * All alerts of the prediction's night, newest first. After sunrise the newest prediction belongs
 * to the coming evening; the previous night's all-clear is then still shown for the morning.
 */
export function alertsForNight(alerts: readonly Alert[], p: Prediction | null | undefined): Alert[] {
  if (!p) return [...alerts];
  const evening = istEvening(p.inputs.sunsetTs);
  const tonight = alerts.filter((a) => a.evening === undefined || a.evening === evening);
  if (tonight.length > 0) return tonight;
  const newest = alerts[0];
  const recentAllClear = newest?.kind === 'all-clear' && Date.parse(p.predictedAtTs) - Date.parse(newest.ts) <= ALL_CLEAR_VISIBLE_MS;
  return recentAllClear ? alerts.filter((a) => a.evening === newest.evening) : [];
}

export function buildHero(input: { prediction: Prediction | null | undefined; alerts: readonly Alert[]; advisories: readonly AdvisoryView[] }): HeroModel {
  const p = input.prediction;
  const alert = alertForNight(input.alerts, p);
  const byId = new Map(input.advisories.map((a) => [a.id, a]));
  const actions: HeroAction[] = (alert?.advisoryIds ?? []).flatMap((id) => {
    const a = byId.get(id);
    if (!a) return [];
    return [{ id, hi: a.actionHi, en: a.actionEn, source: { label: `${a.source.publisher}, ${a.source.title}`, url: a.source.url }, humanReviewed: a.verification.humanReviewed }];
  });

  if (!p) {
    return { risk: 'UNKNOWN', rising: false, provisional: false, minC: null, lowC: null, highC: null, minAtTs: null, forecastMinC: null, degraded: false, reasons: [], actions, alert, predictedAtTs: null };
  }
  const confirmed = confirmedRisk(p);
  // The first run of a night has nothing confirmed yet: show its estimate, marked provisional.
  const provisional = confirmed === 'UNKNOWN' && p.risk !== 'UNKNOWN';
  const risk = provisional ? p.risk : confirmed;
  const b1 = p.details?.estimates.find((e) => e.modelId === 'B1')?.minC ?? null;
  return {
    risk,
    rising: !provisional && ORDER[p.risk] > ORDER[risk],
    provisional,
    minC: p.predictedMinC,
    lowC: p.bandLowC,
    highC: p.bandHighC,
    minAtTs: p.minAtTs,
    forecastMinC: p.inputs.forecastAvailable ? b1 : null,
    degraded: p.degraded,
    reasons: p.reasons,
    // A green night needs no actions; stale actions from an earlier warning are not repeated.
    actions: risk === 'GREEN' || risk === 'UNKNOWN' ? [] : actions,
    alert,
    predictedAtTs: p.predictedAtTs,
  };
}
