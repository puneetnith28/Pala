import type { Model } from '@strands-agents/sdk';
import type { Advisory } from './advisories';
import { type DraftOutcome, draftAlert } from './draft';
import { templateDraft } from './template';
import type { AgentSnapshot } from './tools';

/**
 * Cost and latency control around draftAlert. Prediction runs every 30 minutes, but the LLM is
 * called only for the FIRST alert of each confirmed risk state in a night. Repeated runs with an
 * unchanged cache key reuse the last draft; changed numbers within the same state are redrafted
 * by the free, instant template. The key includes the rounded predicted minimum, so a cached
 * alert never shows stale numbers.
 */

const MIN_BUCKET_C = 0.5;

export function draftCacheKey(s: AgentSnapshot): string {
  const p = s.prediction;
  const bucket = p.predictedMinC === null ? 'none' : String(Math.round(p.predictedMinC / MIN_BUCKET_C) * MIN_BUCKET_C);
  return [s.field.fieldId, s.confirmedRisk, bucket, p.degraded ? 'deg' : 'ok', s.device.status].join('|');
}

export interface DrafterStats {
  llmCalls: number;
  cacheHits: number;
  templateDrafts: number;
}

export function createAlertDrafter(opts: { table: readonly Advisory[]; systemPrompt: string; model?: () => Model | Promise<Model>; timeoutMs?: number }) {
  const cache = new Map<string, DraftOutcome>();
  const llmDraftedStates = new Set<string>();
  const stats: DrafterStats = { llmCalls: 0, cacheHits: 0, templateDrafts: 0 };

  return {
    stats: (): DrafterStats => ({ ...stats }),
    async draft(s: AgentSnapshot): Promise<DraftOutcome & { cached: boolean }> {
      const key = draftCacheKey(s);
      const hit = cache.get(key);
      if (hit) {
        stats.cacheHits++;
        return { ...hit, cached: true };
      }
      const stateKey = `${s.field.fieldId}|${s.confirmedRisk}`;
      let outcome: DraftOutcome;
      if (opts.model && !llmDraftedStates.has(stateKey)) {
        llmDraftedStates.add(stateKey);
        stats.llmCalls++;
        outcome = await draftAlert({ snapshot: s, table: opts.table, systemPrompt: opts.systemPrompt, model: opts.model, timeoutMs: opts.timeoutMs });
      } else {
        stats.templateDrafts++;
        outcome = { draft: templateDraft(s, opts.table), source: 'template', fallbackReasons: [opts.model ? 'repeat alert for an unchanged risk state' : 'template provider selected'], attempts: 0, trace: [] };
      }
      cache.set(key, outcome);
      return { ...outcome, cached: false };
    },
    /** Forget all state, for example at the start of a new night. */
    reset(): void {
      cache.clear();
      llmDraftedStates.clear();
    },
  };
}
