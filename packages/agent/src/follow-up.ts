import { type Advisory, lookupAdvisories } from './advisories';
import { COPY, type Lang, fill, formatTemp, formatTime } from './copy';
import type { AgentSnapshot } from './tools';

/**
 * Conversational follow-up (optional feature): answers a farmer's short question using ONLY the
 * prediction and the cited advisories. Anything outside that scope is sent to the local KVK.
 * Deterministic keyword routing keeps it safe; the farmer's text is never executed or echoed as
 * an instruction.
 */

export type FollowUpIntent = 'action' | 'temperature' | 'out-of-scope';

export interface FollowUpAnswer {
  intent: FollowUpIntent;
  answer: string;
  advisoryIds: string[];
}

const ACTION_WORDS = /(irrigat|water|smoke|protect|what (should|do)|सिंचाई|पानी|धुआ|बचाव|क्या करें|क्या करूँ)/i;
const TEMP_WORDS = /(temperature|how cold|minimum|frost tonight|तापमान|ठंड|पाला)/i;

export function classifyQuestion(question: string): FollowUpIntent {
  if (ACTION_WORDS.test(question)) return 'action';
  if (TEMP_WORDS.test(question)) return 'temperature';
  return 'out-of-scope';
}

export function answerFollowUp(question: string, s: AgentSnapshot, table: readonly Advisory[], lang: Lang): FollowUpAnswer {
  const intent = classifyQuestion(question.slice(0, 300));
  const p = s.prediction;
  if (intent === 'temperature' && p.predictedMinC !== null && p.bandLowC !== null && p.bandHighC !== null && p.minAtTs) {
    return { intent, advisoryIds: [], answer: fill(COPY.minimumLine[lang], { min: formatTemp(p.predictedMinC), low: formatTemp(p.bandLowC), high: formatTemp(p.bandHighC), time: formatTime(p.minAtTs, lang) }) };
  }
  if (intent === 'action') {
    const warn = s.confirmedRisk === 'WATCH' || s.confirmedRisk === 'DANGER';
    if (!warn) return { intent, advisoryIds: [], answer: COPY.noActionsGreen[lang] };
    const hits = lookupAdvisories(table, { crop: s.field.crop, region: s.field.advisoryRegion, risk: s.confirmedRisk });
    if (hits.length === 0) return { intent, advisoryIds: [], answer: COPY.askKvk[lang] };
    return { intent, advisoryIds: hits.map((a) => a.id), answer: hits.map((a) => (lang === 'hi' ? a.actionHi : a.actionEn)).join(' ') };
  }
  return { intent: 'out-of-scope', advisoryIds: [], answer: COPY.askKvk[lang] };
}
