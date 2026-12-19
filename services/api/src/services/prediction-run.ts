import type { Logger } from '@pala/core';
import type { Repo } from '../repo/repo';
import type { RunRequest } from '../scheduler/scheduler';

export interface PredictionRunDeps {
  repo: Repo;
  fieldId: string;
  log: Logger;
}

export interface PredictionRunResult {
  fieldId: string;
  nowTs: string;
  reason: RunRequest['reason'];
  status: 'no-op';
}

/**
 * The unit of work for one prediction run. Until the prediction engine is connected this is a
 * logged no-op, so scheduling and the admin trigger can be tested end to end.
 */
export async function runPrediction(deps: PredictionRunDeps, req: RunRequest): Promise<PredictionRunResult> {
  deps.log.info('prediction run', { fieldId: deps.fieldId, nowTs: req.nowTs, reason: req.reason, status: 'no-op' });
  return { fieldId: deps.fieldId, nowTs: req.nowTs, reason: req.reason, status: 'no-op' };
}
