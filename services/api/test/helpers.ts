import { fileURLToPath } from 'node:url';
import { createLogger, loadTrainedModels, thresholdsFor, type Logger } from '@pala/core';
import type { HttpEvent } from '../src/http/types';
import type { PredictionSetup } from '../src/runtime';

/** Real trained models and potato thresholds for Farrukhabad; no forecast unless one is given. */
export function testPrediction(getForecast: PredictionSetup['getForecast'] = async () => undefined): PredictionSetup {
  return {
    site: { lat: 27.39, lon: 79.58 },
    thresholds: thresholdsFor('potato'),
    models: loadTrainedModels(fileURLToPath(new URL('../../../models', import.meta.url))),
    getForecast,
  };
}

export const silentLog: Logger = createLogger({ component: 'test', sink: () => undefined });

export function httpEvent(
  method: string,
  path: string,
  opts: { body?: unknown; headers?: Record<string, string>; query?: Record<string, string>; rawBody?: string } = {},
): HttpEvent {
  return {
    rawPath: path,
    requestContext: { http: { method, path } },
    headers: opts.headers ?? {},
    queryStringParameters: opts.query,
    body: opts.rawBody ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
  };
}

/** A controllable wall clock for tests. */
export function fixedClock(iso: string): { now: () => Date; set: (iso: string) => void } {
  let current = new Date(iso);
  return { now: () => new Date(current), set: (next) => (current = new Date(next)) };
}
