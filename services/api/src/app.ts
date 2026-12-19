import type { Logger } from '@pala/core';
import { createRunPredictionHandler } from './handlers/admin';
import { createIngestHandler } from './handlers/ingest';
import {
  createGetAlertsHandler,
  createGetDeviceHealthHandler,
  createGetLatestPredictionHandler,
  createGetLatestReadingsHandler,
  createGetReadingsHandler,
} from './handlers/queries';
import { json } from './http/responses';
import { type Route, createRouter } from './http/router';
import type { Handler } from './http/types';
import type { Repo, StoredReading } from './repo/repo';
import { type TraceStore, createGetLatestTraceHandler } from './services/agent-trace';
import type { AudioCache } from '@pala/delivery/audio-cache';
import { createGetAudioHandler } from './handlers/audio';

export interface AppDeps {
  /** Protects /admin routes; without it every admin request is refused. */
  adminApiKey?: string;
  /** Triggers one prediction run for a data-time instant (manual admin route). */
  runPrediction?: (nowTs: string) => Promise<unknown>;
  onStored?: (reading: StoredReading) => void;
  /** Latest redacted agent trace per field (GET /agent/trace/latest). */
  traceStore?: TraceStore;
  /** Cached alert audio served at GET /audio/{key}. */
  audioCache?: AudioCache;
  repo: Repo;
  deviceKeys: ReadonlyMap<string, string>;
  defaultFieldId: string;
  now: () => Date;
  log: Logger;
  allowedOrigins?: readonly string[];
  /** Extra routes contributed by later modules (for example admin and prediction runs). */
  extraRoutes?: readonly Route[];
}

/** Builds the complete API as one handler, used by Express, SAM-style entry points and tests. */
export function createApp(deps: AppDeps): Handler {
  const routes: Route[] = [
    { method: 'GET', path: '/health', handler: async () => json(200, { status: 'ok' }) },
    { method: 'POST', path: '/readings', handler: createIngestHandler(deps) },
    { method: 'GET', path: '/readings', handler: createGetReadingsHandler(deps) },
    { method: 'GET', path: '/readings/latest', handler: createGetLatestReadingsHandler(deps) },
    { method: 'GET', path: '/devices/{deviceId}/health', handler: createGetDeviceHealthHandler(deps) },
    { method: 'GET', path: '/predictions/latest', handler: createGetLatestPredictionHandler(deps) },
    { method: 'GET', path: '/alerts', handler: createGetAlertsHandler(deps) },
    ...(deps.runPrediction
      ? [{ method: 'POST' as const, path: '/admin/run-prediction', handler: createRunPredictionHandler({ adminApiKey: deps.adminApiKey, now: deps.now, run: deps.runPrediction }) }]
      : []),
    ...(deps.traceStore ? [{ method: 'GET' as const, path: '/agent/trace/latest', handler: createGetLatestTraceHandler(deps.traceStore, deps.defaultFieldId) }] : []),
    ...(deps.audioCache ? [{ method: 'GET' as const, path: '/audio/{key}', handler: createGetAudioHandler(deps.audioCache) }] : []),
    ...(deps.extraRoutes ?? []),
  ];
  return createRouter(routes, deps.log, deps.allowedOrigins);
}
