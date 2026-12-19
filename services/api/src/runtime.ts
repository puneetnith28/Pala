import { type ApiStatus, type Config, type Logger, dataModeBadge } from '@pala/core';
import { createApp } from './app';
import type { Handler } from './http/types';
import type { Repo } from './repo/repo';
import { createDataTimeScheduler, createIntervalScheduler, createSerialRunner, type RunRequest } from './scheduler/scheduler';
import { type PredictionRunDeps, type PredictionRunResult, runPrediction } from './services/prediction-run';
import { type AlertingDeps, eveningOf, runAlerting } from './services/alerting';
import type { TraceStore } from './services/agent-trace';
import type { AudioCache } from '@pala/delivery/audio-cache';
import { createAdvisoriesHandler, createForecastHandler, createStatusHandler } from './handlers/dashboard';
import type { Route } from './http/router';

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
  /** Alert drafting and delivery after each stored prediction run (optional). */
  alerting?: Omit<AlertingDeps, 'repo' | 'log' | 'now' | 'deviceId' | 'dataMode' | 'traceStore' | 'cache'> & { traceStore?: TraceStore; cache: AudioCache };
}): LocalRuntime {
  const { config, repo, log, now } = opts;
  const deps: PredictionRunDeps = { ...opts.prediction, repo, fieldId: config.fieldId, deviceId: config.deviceId, log };
  const alerting = opts.alerting;
  const runOnce = async (req: RunRequest): Promise<PredictionRunResult> => {
    const result = await runPrediction(deps, req);
    if (alerting && result.status === 'stored') {
      try {
        await runAlerting(
          { ...alerting, repo, log, now, deviceId: config.deviceId, dataMode: config.dataMode },
          { prediction: result.prediction, confirmedRisk: result.confirmedRisk, evening: eveningOf(result.prediction.inputs.sunsetTs) },
        );
      } catch (err) {
        log.error('alerting failed; prediction kept', { nowTs: req.nowTs, err });
      }
    }
    return result;
  };
  const runner = createSerialRunner(
    async (req) => void (await runOnce(req)),
    (err, req) => log.error('prediction run failed', { nowTs: req.nowTs, reason: req.reason, err }),
  );

  const interval = config.dataMode === 'live' ? createIntervalScheduler({ trigger: runner.trigger, intervalMin: opts.intervalMin, now }) : undefined;
  const dataTime = config.dataMode === 'live' ? undefined : createDataTimeScheduler({ trigger: runner.trigger, intervalMin: opts.intervalMin });
  interval?.start();

  const status = (): ApiStatus => ({
    dataMode: config.dataMode,
    badge: dataModeBadge(config.dataMode),
    fieldId: config.fieldId,
    deviceId: config.deviceId,
    site: alerting ? { name: alerting.field.siteName, crop: alerting.field.crop, advisoryRegion: alerting.field.advisoryRegion } : undefined,
    thresholds: {
      watchC: opts.prediction.thresholds.watchC,
      dangerC: opts.prediction.thresholds.dangerC,
      verified: opts.prediction.thresholds.verified,
      source: opts.prediction.thresholds.source,
    },
    deliveryMode: alerting ? alerting.sender.mode : 'off',
    llmProvider: config.llmProvider,
    serverTime: now().toISOString(),
  });
  const dashboardRoutes: Route[] = [
    { method: 'GET', path: '/status', handler: createStatusHandler(status) },
    { method: 'GET', path: '/forecast', handler: createForecastHandler(opts.prediction.getForecast) },
    ...(alerting ? [{ method: 'GET' as const, path: '/advisories', handler: createAdvisoriesHandler(alerting.table) }] : []),
  ];

  const app = createApp({
    repo,
    deviceKeys: config.deviceKeys,
    defaultFieldId: config.fieldId,
    adminApiKey: config.adminApiKey,
    now,
    log,
    traceStore: alerting?.traceStore,
    audioCache: alerting?.cache,
    extraRoutes: dashboardRoutes,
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
