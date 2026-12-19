import { z } from 'zod';
import type { DraftOutcome } from './draft';
import type { AgentSnapshot } from './tools';

/**
 * Compact, redacted trace of one drafting run for the dashboard's collapsible "how this alert
 * was made" panel. It shows tool calls, the advisories used and why the template was used, but
 * never secrets, chat ids or the farmer's free text (notes are reduced to a length marker).
 */

export const AgentTraceSchema = z.object({
  ts: z.string(),
  fieldId: z.string(),
  source: z.enum(['llm', 'template']),
  cached: z.boolean(),
  attempts: z.number().int().nonnegative(),
  fallbackReasons: z.array(z.string()),
  confirmedRisk: z.string(),
  advisoryIds: z.array(z.string()),
  tools: z.array(z.object({ tool: z.string(), input: z.string(), output: z.string() })),
  notes: z.string().optional(),
});
export type AgentTrace = z.output<typeof AgentTraceSchema>;

const SECRET_PATTERN = /(api[_-]?key|token|secret|password|chat[_-]?id)["']?\s*[:=]\s*["']?[^\s"',}]+/gi;
const MAX_SUMMARY = 240;

export function redact(text: string): string {
  return text.replace(SECRET_PATTERN, (m) => `${m.split(/[:=]/)[0]}=[redacted]`);
}

function summarise(value: unknown): string {
  const text = redact(typeof value === 'string' ? value : JSON.stringify(value));
  return text.length > MAX_SUMMARY ? `${text.slice(0, MAX_SUMMARY - 1)}…` : text;
}

export function buildAgentTrace(outcome: DraftOutcome & { cached?: boolean }, snapshot: AgentSnapshot, nowIso: string): AgentTrace {
  return AgentTraceSchema.parse({
    ts: nowIso,
    fieldId: snapshot.field.fieldId,
    source: outcome.source,
    cached: outcome.cached ?? false,
    attempts: outcome.attempts,
    fallbackReasons: outcome.fallbackReasons.map((r) => summarise(r)),
    confirmedRisk: snapshot.confirmedRisk,
    advisoryIds: outcome.draft.advisoryIds,
    tools: outcome.trace.map((t) => ({ tool: t.tool, input: summarise(t.input), output: summarise(t.output) })),
    ...(snapshot.notes ? { notes: `[field notes provided: ${snapshot.notes.length} characters, not shown]` } : {}),
  });
}
