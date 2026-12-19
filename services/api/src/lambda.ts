/**
 * AWS Lambda entry point (also used by `sam local start-api`). It wraps exactly the same router
 * as the Express dev server. The app is built once per container (cold start) and reused.
 */
import { createLogger, loadConfig } from '@pala/core';
import { createApp } from './app';
import type { Handler, HttpEvent, HttpResult } from './http/types';
import { createRepo } from './repo';

let cached: Handler | undefined;

function buildApp(): Handler {
  const config = loadConfig();
  const log = createLogger({ component: 'lambda', level: config.logLevel });
  return createApp({
    repo: createRepo(config),
    deviceKeys: config.deviceKeys,
    defaultFieldId: config.fieldId,
    now: () => new Date(),
    log,
  });
}

export async function handler(event: HttpEvent): Promise<HttpResult> {
  cached ??= buildApp();
  return cached(event);
}
