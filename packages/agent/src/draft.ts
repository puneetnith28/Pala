import type { Model } from '@strands-agents/sdk';
import type { Advisory } from './advisories';
import { type ToolTraceEntry, runStrandsDraft } from './agent';
import type { AlertDraft } from './draft-schema';
import { templateDraft } from './template';
import type { AgentSnapshot } from './tools';
import { validateDraft } from './validate';

/**
 * The single entry point for alert drafting. With no model (provider "template") the template
 * is used directly. With a model, the Strands agent drafts, the validator checks, one retry is
 * allowed, and any failure, timeout or invalid draft falls back to the template, with the reason
 * recorded. An alert is always produced.
 */

export const LLM_TIMEOUT_MS = 8_000;
export const MAX_LLM_ATTEMPTS = 2;

export interface DraftOutcome {
  draft: AlertDraft;
  source: 'llm' | 'template';
  /** Why the template was used, or empty when the LLM draft was accepted. */
  fallbackReasons: string[];
  attempts: number;
  trace: ToolTraceEntry[];
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`LLM timed out after ${ms} ms`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

export async function draftAlert(args: {
  snapshot: AgentSnapshot;
  table: readonly Advisory[];
  /** Omit for the template provider. A factory, so each attempt gets a fresh model. */
  model?: () => Model | Promise<Model>;
  systemPrompt: string;
  timeoutMs?: number;
}): Promise<DraftOutcome> {
  const template = () => templateDraft(args.snapshot, args.table);
  if (!args.model) return { draft: template(), source: 'template', fallbackReasons: ['template provider selected'], attempts: 0, trace: [] };

  const reasons: string[] = [];
  let trace: ToolTraceEntry[] = [];
  for (let attempt = 1; attempt <= MAX_LLM_ATTEMPTS; attempt++) {
    try {
      const model = await args.model();
      const result = await withTimeout(runStrandsDraft({ model, snapshot: args.snapshot, table: args.table, systemPrompt: args.systemPrompt }), args.timeoutMs ?? LLM_TIMEOUT_MS);
      trace = result.trace;
      const check = validateDraft(result.draft, args.snapshot, args.table);
      if (check.ok) return { draft: result.draft, source: 'llm', fallbackReasons: [], attempts: attempt, trace };
      reasons.push(`attempt ${attempt}: invalid draft (${check.errors.join('; ')})`);
    } catch (err) {
      reasons.push(`attempt ${attempt}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { draft: template(), source: 'template', fallbackReasons: reasons, attempts: MAX_LLM_ATTEMPTS, trace };
}
