import { z } from 'zod';
import { UtcTimestampSchema, secretMatches } from '@pala/core';
import { errorResult, json, parseJsonBody } from '../http/responses';
import type { Handler } from '../http/types';

const RunBody = z.object({ nowTs: UtcTimestampSchema.optional() }).strict();

export interface AdminDeps {
  /** Without a configured admin key every admin request is refused. */
  adminApiKey?: string;
  now: () => Date;
  run: (nowTs: string) => Promise<unknown>;
}

/** POST /admin/run-prediction: manual, demo-friendly trigger for one prediction run. */
export function createRunPredictionHandler(deps: AdminDeps): Handler {
  return async (event) => {
    if (!secretMatches(deps.adminApiKey, event.headers['x-admin-key'])) return errorResult(401, 'unauthorized');
    let nowTs = deps.now().toISOString();
    if (event.body) {
      const body = parseJsonBody(event);
      if (!body.ok) return body.result;
      const parsed = RunBody.safeParse(body.value);
      if (!parsed.success) return errorResult(400, z.flattenError(parsed.error));
      nowTs = parsed.data.nowTs ?? nowTs;
    }
    return json(200, { triggered: true, result: await deps.run(nowTs) });
  };
}
