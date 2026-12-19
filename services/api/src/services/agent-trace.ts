import { type AgentTrace, AgentTraceSchema } from '@pala/agent/trace';
import { z } from 'zod';
import { errorResult, json } from '../http/responses';
import type { Handler } from '../http/types';

/**
 * Latest agent trace per field, for the dashboard's "how this alert was made" panel. Traces are
 * already redacted by buildAgentTrace; they are kept in memory (a trace only explains the most
 * recent alert and is cheap to rebuild).
 */
export interface TraceStore {
  put(trace: AgentTrace): void;
  latest(fieldId: string): AgentTrace | undefined;
  /** Forgets all traces (demo reset). */
  clear?(): void;
}

export function createMemoryTraceStore(): TraceStore {
  const byField = new Map<string, AgentTrace>();
  return {
    put: (trace) => void byField.set(trace.fieldId, AgentTraceSchema.parse(trace)),
    latest: (fieldId) => byField.get(fieldId),
    clear: () => byField.clear(),
  };
}

const Query = z.object({ fieldId: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/).optional() });

/** GET /agent/trace/latest?fieldId */
export function createGetLatestTraceHandler(store: TraceStore, defaultFieldId: string): Handler {
  return async (event) => {
    const q = Query.safeParse(event.queryStringParameters ?? {});
    if (!q.success) return errorResult(400, z.flattenError(q.error));
    const fieldId = q.data.fieldId ?? defaultFieldId;
    const trace = store.latest(fieldId);
    return trace ? json(200, trace) : errorResult(404, `no agent trace yet for field ${fieldId}`);
  };
}
