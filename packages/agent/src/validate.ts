import { type Advisory, lookupAdvisories } from './advisories';
import { formatTemp, formatTime } from './copy';
import { AlertDraftSchema } from './draft-schema';
import { needsUncertaintyNote } from './template';
import type { AgentSnapshot } from './tools';

/**
 * Validates an alert draft against the snapshot before anything is shown or sent. Model-written
 * numbers and advisory ids are never trusted: every rule here is checked in code.
 */

const DEVANAGARI = /[\u0900-\u097F]/;
const NUMBER = /-?\d+(?:\.\d+)?/g;

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

/** Every number the alert may contain: the prediction's (as displayed), times, thresholds and the cited advice's own. */
function allowedNumbers(s: AgentSnapshot, cited: readonly Advisory[]): Set<string> {
  const p = s.prediction;
  const values = new Set<string>();
  const addNumbersIn = (text: string) => (text.match(NUMBER) ?? []).forEach((n) => values.add(n.replace(/^-/, '')));
  for (const v of [p.predictedMinC, p.bandLowC, p.bandHighC]) if (v !== null) addNumbersIn(formatTemp(v));
  if (p.minAtTs) for (const lang of ['hi', 'en'] as const) addNumbersIn(formatTime(p.minAtTs, lang));
  addNumbersIn(`${s.thresholds.watchC} ${s.thresholds.dangerC}`);
  for (const a of cited) {
    addNumbersIn(a.actionEn);
    addNumbersIn(a.actionHi);
  }
  ['1', '2', '3', '4'].forEach((n) => values.add(n)); // list numbering of up to four actions
  return values;
}

export function validateDraft(draft: unknown, s: AgentSnapshot, table: readonly Advisory[]): ValidationResult {
  const parsed = AlertDraftSchema.safeParse(draft);
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.map((i) => `schema: ${i.path.join('.')} ${i.message}`) };
  const d = parsed.data;
  const errors: string[] = [];
  const warn = s.confirmedRisk === 'WATCH' || s.confirmedRisk === 'DANGER';
  const available = warn ? lookupAdvisories(table, { crop: s.field.crop, region: s.field.advisoryRegion, risk: s.confirmedRisk }) : [];
  const availableIds = new Set(available.map((a) => a.id));

  if (d.severity !== s.confirmedRisk) errors.push(`severity ${d.severity} does not match the confirmed risk ${s.confirmedRisk}`);
  for (const id of d.advisoryIds) if (!availableIds.has(id)) errors.push(`advisory ${id} is not a cited advisory for this crop, region and risk`);
  if (new Set(d.advisoryIds).size !== d.advisoryIds.length) errors.push('advisory ids are repeated');
  if (warn && available.length > 0 && d.advisoryIds.length === 0) errors.push('cited advisories exist but none were used');
  if (warn && available.length === 0 && !d.askKvk) errors.push('no cited advisory applies, so the alert must point to the local KVK');
  if (!warn && (d.advisoryIds.length > 0 || d.askKvk)) errors.push(`a ${s.confirmedRisk} alert must not carry protective actions`);

  for (const [field, text] of [['headlineHi', d.headlineHi], ['bodyHi', d.bodyHi]] as const) {
    if (!DEVANAGARI.test(text)) errors.push(`${field} must be written in Hindi (Devanagari)`);
  }
  if (needsUncertaintyNote(s) && !(d.uncertaintyNoteHi && d.uncertaintyNoteEn)) errors.push('an uncertainty note is required (wide band, degraded data or sensor not reporting)');

  const allowed = allowedNumbers(s, available.filter((a) => d.advisoryIds.includes(a.id)));
  const texts = [d.headlineHi, d.bodyHi, d.headlineEn, d.bodyEn, d.uncertaintyNoteHi ?? '', d.uncertaintyNoteEn ?? ''];
  for (const n of texts.flatMap((t) => t.match(NUMBER) ?? [])) {
    const plain = n.replace(/^-/, '');
    if (!allowed.has(plain)) errors.push(`number ${n} does not come from the prediction or a cited advisory`);
  }
  return { ok: errors.length === 0, errors: [...new Set(errors)] };
}
