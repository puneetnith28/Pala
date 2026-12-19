import type { Config, Logger } from '@pala/core';
import { createApp } from './app';
import type { Handler } from './http/types';
import type { Repo } from './repo/repo';
import { createDataTimeScheduler, createIntervalScheduler, createSerialRunner, type RunRequest } from './scheduler/scheduler';
import { type PredictionRunDeps, runPrediction } from './services/prediction-run';

export interface LocalRuntime {
  app: Handler;
  /** Resolves when no prediction run is in progress (useful in tests and on shutdown). */
  idle(): Promise<void>;
  stop(): void;
}

/** What the prediction engine needs beyond the repository and configuration. */
export type PredictionSetup = Pick<PredictionRunDeps, 'site' | 'thresholds' | 'models' | 'getForecast'>;

/**
 * Composes the local API with its prediction scheduler:
 * - DATA_MODE=live: wall-clock interval runs (EventBridge plays this role on AWS);
 * - simulated / replay: runs follow data time as readings arrive.
 * Manual runs go through the same serial runner, so runs never overlap.
 */
export function createLocalRuntime(opts: {
  config: Config;
  repo: Repo;
  log: Logger;
  now: () => Date;
  prediction: PredictionSetup;
  intervalMin?: number;
}): LocalRuntime {
  const { config, repo, log, now } = opts;
  const deps: PredictionRunDeps = { ...opts.prediction, repo, fieldId: config.fieldId, deviceId: config.deviceId, log };
  const runOnce = (req: RunRequest) => runPrediction(deps, req);
  const runner = createSerialRunner(
    async (req) => void (await runOnce(req)),
    (err, req) => log.error('prediction run failed', { nowTs: req.nowTs, reason: req.reason, err }),
  );

  const interval = config.dataMode === 'live' ? createIntervalScheduler({ trigger: runner.trigger, intervalMin: opts.intervalMin, now }) : undefined;
  const dataTime = config.dataMode === 'live' ? undefined : createDataTimeScheduler({ trigger: runner.trigger, intervalMin: opts.intervalMin });
  interval?.start();

  const app = createApp({
    repo,
    deviceKeys: config.deviceKeys,
    defaultFieldId: config.fieldId,
    adminApiKey: config.adminApiKey,
    now,
    log,
    // Only the device that feeds this field drives its prediction runs.
    onStored: dataTime
      ? (reading) => {
          if (reading.deviceId === config.deviceId) void dataTime.observe(reading.ts, reading.quality.includes('lateArrival'));
        }
      : undefined,
    runPrediction: async (nowTs) => {
      await runner.idle();
      return runOnce({ nowTs, reason: 'manual' });
    },
  });

  return { app, idle: runner.idle, stop: () => interval?.stop() };
}
