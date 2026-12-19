import { type Advisory, lookupAdvisories } from './advisories';
import { COPY, type Lang, fill, formatTemp, formatTime, headline } from './copy';
import type { AlertDraft } from './draft-schema';
import type { AgentSnapshot } from './tools';

/**
 * Deterministic alert generator: the default demo path and the fallback for any LLM failure.
 * It uses only the snapshot's numbers, the copy deck and cited advisories, so it needs no API key
 * and always produces an alert that passes the validator.
 */

/** A band wider than this (C) is called uncertain in the alert. */
export const UNCERTAIN_BAND_WIDTH_C = 2.5;

export function needsUncertaintyNote(s: AgentSnapshot): boolean {
  const p = s.prediction;
  const wide = p.bandLowC !== null && p.bandHighC !== null && p.bandHighC - p.bandLowC > UNCERTAIN_BAND_WIDTH_C;
  return wide || p.degraded || s.device.status !== 'ok';
}

function body(s: AgentSnapshot, actions: readonly Advisory[], lang: Lang): string {
  const p = s.prediction;
  const parts: string[] = [];
  if (p.predictedMinC !== null && p.bandLowC !== null && p.bandHighC !== null && p.minAtTs) {
    parts.push(fill(COPY.minimumLine[lang], { min: formatTemp(p.predictedMinC), low: formatTemp(p.bandLowC), high: formatTemp(p.bandHighC), time: formatTime(p.minAtTs, lang) }));
  }
  if (s.device.status !== 'ok') parts.push(COPY.sensorOffline[lang]);
  if (s.confirmedRisk === 'WATCH' || s.confirmedRisk === 'DANGER') {
    if (actions.length > 0) parts.push(`${COPY.actionsIntro[lang]} ${actions.map((a, i) => `${i + 1}. ${lang === 'hi' ? a.actionHi : a.actionEn}`).join(' ')}`);
    else parts.push(COPY.askKvk[lang]);
  } else if (s.confirmedRisk === 'GREEN') {
    parts.push(COPY.noActionsGreen[lang]);
  } else if (parts.length === 0) {
    parts.push(COPY.degraded[lang]); // UNKNOWN with nothing to report: say so plainly
  }
  if (!s.thresholds.verified && s.confirmedRisk !== 'UNKNOWN') parts.push(COPY.thresholdsUnverified[lang]);
  return parts.join(' ');
}

export function templateDraft(s: AgentSnapshot, table: readonly Advisory[]): AlertDraft {
  const warn = s.confirmedRisk === 'WATCH' || s.confirmedRisk === 'DANGER';
  const actions = warn ? lookupAdvisories(table, { crop: s.field.crop, region: s.field.advisoryRegion, risk: s.confirmedRisk }) : [];
  const note = needsUncertaintyNote(s);
  return {
    severity: s.confirmedRisk,
    headlineHi: headline(s.confirmedRisk, 'hi'),
    bodyHi: body(s, actions, 'hi'),
    headlineEn: headline(s.confirmedRisk, 'en'),
    bodyEn: body(s, actions, 'en'),
    advisoryIds: actions.map((a) => a.id),
    askKvk: warn && actions.length === 0,
    ...(note ? { uncertaintyNoteHi: (s.prediction.degraded ? COPY.degraded : COPY.uncertain).hi, uncertaintyNoteEn: (s.prediction.degraded ? COPY.degraded : COPY.uncertain).en } : {}),
  };
}
