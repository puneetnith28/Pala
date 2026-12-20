import { type ApiStatus, type Config, type Logger, dataModeBadge } from '@pala/core';
import { createPollySynthesizer } from '@pala/delivery';
import { createApp } from './app';
import type { Handler } from './http/types';
import type { Repo } from './repo/repo';
import { createDataTimeScheduler, createIntervalScheduler, createSerialRunner, type RunRequest } from './scheduler/scheduler';
import { type PredictionRunDeps, type PredictionRunResult, runPrediction } from './services/prediction-run';
import { type AlertingDeps, eveningOf, runAlerting } from './services/alerting';
import type { TraceStore } from './services/agent-trace';
import type { AudioCache } from '@pala/delivery/audio-cache';
import { createAdvisoriesHandler, createForecastHandler, createStatusHandler } from './handlers/dashboard';
import { createDemoAdminHandler, createGetDemoHandler } from './handlers/demo';
import { type DemoController, createDemoController } from './services/demo';
import type { HttpEvent } from './http/types';
import type { Route } from './http/router';

export interface LocalRuntime {
  app: Handler;
  /** Resolves when no prediction run is in progress (useful in tests and on shutdown). */
  idle(): Promise<void>;
  /** Present when demo controls are enabled. */
  demo?: DemoController;
  /**
   * One wall-clock prediction run, as the in-process interval timer would make it. Used by an
   * external scheduler (EventBridge Scheduler on AWS). Waits for any run in progress, then runs;
   * rejects if the run fails, so the scheduler's invocation shows as failed.
   */
  runScheduled(nowTs: string): Promise<void>;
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
  /**
   * Who fires wall-clock runs in live mode: an in-process timer (default, the local server) or an
   * external scheduler calling `runScheduled` (Lambda, where a timer would not survive a freeze).
   */
  scheduling?: 'in-process' | 'external';
  /** Alert drafting and delivery after each stored prediction run (optional). */
  alerting?: Omit<AlertingDeps, 'repo' | 'log' | 'now' | 'deviceId' | 'dataMode' | 'traceStore' | 'cache'> & { traceStore?: TraceStore; cache: AudioCache };
  /**
   * Demo controls (simulated or replay mode only). `clearStore` empties the repository; it is
   * only offered for the in-memory store, so a demo reset can never wipe a real table.
   */
  demo?: { site: { lat: number; lon: number }; replayDir: string; replayIndexPath?: string; clearStore?: () => Promise<void> };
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

  const inProcessTimer = config.dataMode === 'live' && opts.scheduling !== 'external';
  const interval = inProcessTimer ? createIntervalScheduler({ trigger: runner.trigger, intervalMin: opts.intervalMin, now }) : undefined;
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
  // Demo controller: posts readings through the same app (same validation, same scheduler).
  let appRef: Handler | undefined;
  const deviceKey = [...config.deviceKeys.entries()].find(([, id]) => id === config.deviceId)?.[0];
  const demoDisabledReason = !opts.demo
    ? 'demo controls are not configured'
    : config.dataMode === 'live'
      ? 'demo controls are disabled with a live sensor'
      : !opts.demo.clearStore
        ? 'demo reset needs the in-memory store (REPO=memory)'
        : !deviceKey
          ? `no device key configured for ${config.deviceId}`
          : undefined;
  const demo: DemoController | undefined =
    opts.demo && !demoDisabledReason
      ? createDemoController({
          dataMode: config.dataMode,
          deviceId: config.deviceId,
          site: opts.demo.site,
          replayDir: opts.demo.replayDir,
          replayIndexPath: opts.demo.replayIndexPath,
          now,
          log,
          ingest: async (payload) => {
            const event: HttpEvent = {
              rawPath: '/readings',
              requestContext: { http: { method: 'POST', path: '/readings' } },
              headers: { 'x-api-key': deviceKey!, 'content-type': 'application/json' },
              body: JSON.stringify(payload),
            };
            return (await appRef!(event)).statusCode;
          },
          idle: runner.idle,
          latestAlert: async () => (await repo.listAlerts(config.fieldId, 1))[0],
          resetStore: async () => {
            await opts.demo!.clearStore!();
            alerting?.traceStore?.clear?.();
            dataTime?.reset();
          },
        })
      : undefined;
  const demoAdmin = { adminApiKey: config.adminApiKey, demo, disabledReason: demoDisabledReason };

  const dashboardRoutes: Route[] = [
    {
      method: 'GET',
      path: '/demo',
      handler: createGetDemoHandler(demo, demoDisabledReason, () => {
        const budget = alerting?.demoSendGuard?.status();
        return { deliveryMode: alerting ? alerting.sender.mode : 'off', ...(budget ? { demoBudget: budget } : {}) };
      }),
    },
    { method: 'POST', path: '/admin/demo/start', handler: createDemoAdminHandler(demoAdmin, 'start') },
    { method: 'POST', path: '/admin/demo/stop', handler: createDemoAdminHandler(demoAdmin, 'stop') },
    { method: 'POST', path: '/admin/demo/reset', handler: createDemoAdminHandler(demoAdmin, 'reset') },
    { method: 'GET', path: '/status', handler: createStatusHandler(status) },
    { method: 'GET', path: '/forecast', handler: createForecastHandler(opts.prediction.getForecast) },
    ...(alerting ? [{ method: 'GET' as const, path: '/advisories', handler: createAdvisoriesHandler(alerting.table) }] : []),
  ];

  const app = createApp({
    repo,
    deviceKeys: config.deviceKeys,
    defaultFieldId: config.fieldId,
    adminApiKey: config.adminApiKey,
    readApiKey: config.readApiKey,
    now,
    log,
    traceStore: alerting?.traceStore,
    audioCache: alerting?.cache,
    synthesizer: alerting?.cache ? async (text) => (await createPollySynthesizer({ region: config.pollyRegion }).synthesize(text)).audio : undefined,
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

  appRef = app;

  return {
    app,
    idle: runner.idle,
    demo,
    runScheduled: async (nowTs) => {
      await runner.idle();
      await runOnce({ nowTs, reason: 'interval' });
    },
    stop: () => {
      interval?.stop();
      void demo?.stop();
    },
  };
}
