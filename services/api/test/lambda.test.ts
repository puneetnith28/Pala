import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createLogger } from '@pala/core';
import type { HttpEvent } from '../src/http/types';
import { type Built, buildFromEnvironment, createLambdaHandler, isScheduledPrediction, lambdaPaths } from '../src/lambda';

const log = createLogger({ component: 'test', level: 'error' });
const httpEvent = (path: string): HttpEvent => ({ rawPath: path, requestContext: { http: { method: 'GET', path } }, headers: {} });

function fakeBuilt(overrides: Partial<Built> = {}) {
  const calls: string[] = [];
  const built: Built = {
    app: vi.fn(async () => {
      calls.push('app');
      return { statusCode: 200, headers: {}, body: '{}' };
    }),
    runtime: {
      idle: vi.fn(async () => void calls.push('idle')),
      runScheduled: vi.fn(async () => void calls.push('scheduled')),
    },
    log,
    liveSensor: true,
    ...overrides,
  };
  return { built, calls };
}

describe('isScheduledPrediction', () => {
  it('recognises only the schedule input', () => {
    expect(isScheduledPrediction({ pala: 'run-prediction' })).toBe(true);
    expect(isScheduledPrediction({ pala: 'other' })).toBe(false);
    expect(isScheduledPrediction(httpEvent('/status'))).toBe(false);
    expect(isScheduledPrediction(null)).toBe(false);
  });
});

describe('Lambda handler', () => {
  it('answers HTTP through the app, then waits for the prediction work ingest may have started', async () => {
    const { built, calls } = fakeBuilt();
    const handler = createLambdaHandler(async () => built);
    const res = await handler(httpEvent('/status'));
    expect(res.statusCode).toBe(200);
    expect(calls).toEqual(['app', 'idle']);
  });

  it('runs one wall-clock prediction for the scheduled event in live sensor mode', async () => {
    const { built, calls } = fakeBuilt();
    const handler = createLambdaHandler(async () => built);
    const before = Date.now();
    await expect(handler({ pala: 'run-prediction' })).resolves.toEqual({ status: 'ran' });
    expect(calls).toEqual(['scheduled']);
    const nowTs = vi.mocked(built.runtime.runScheduled).mock.calls[0]![0];
    expect(Date.parse(nowTs)).toBeGreaterThanOrEqual(before);
  });

  it('skips the scheduled event outside live sensor mode (simulated and replay run on data time)', async () => {
    const { built, calls } = fakeBuilt({ liveSensor: false });
    const handler = createLambdaHandler(async () => built);
    await expect(handler({ pala: 'run-prediction' })).resolves.toEqual({ status: 'skipped', reason: 'not in live sensor mode' });
    expect(calls).toEqual([]);
  });

  it('fails the invocation when the scheduled run fails, so the error is visible', async () => {
    const { built } = fakeBuilt();
    vi.mocked(built.runtime.runScheduled).mockRejectedValueOnce(new Error('table unavailable'));
    const handler = createLambdaHandler(async () => built);
    await expect(handler({ pala: 'run-prediction' })).rejects.toThrow('table unavailable');
  });

  it('builds once per container, and retries a cold start that failed', async () => {
    const { built } = fakeBuilt();
    const build = vi.fn<() => Promise<Built>>().mockRejectedValueOnce(new Error('SSM unavailable')).mockResolvedValue(built);
    const handler = createLambdaHandler(build);
    await expect(handler(httpEvent('/status'))).rejects.toThrow('SSM unavailable');
    await handler(httpEvent('/status'));
    await handler(httpEvent('/status'));
    expect(build).toHaveBeenCalledTimes(2);
  });
});

describe('buildFromEnvironment', () => {
  it('builds the full product from a package laid out as the Lambda bundle, without calling SSM', async () => {
    const root = mkdtempSync(join(tmpdir(), 'pala-lambda-'));
    const paths = lambdaPaths(root);
    mkdirSync(paths.modelsDir, { recursive: true });
    mkdirSync(paths.dataDir, { recursive: true });
    mkdirSync(join(root, 'assets'), { recursive: true });
    cpSync('data/sites.json', join(paths.dataDir, 'sites.json'));
    for (const m of ['b0.json', 'm1.json', 'm3.json']) cpSync(join('models', m), join(paths.modelsDir, m));
    cpSync('packages/agent/data/advisories.json', paths.advisoriesPath!);
    cpSync('packages/delivery/assets/placeholder-alert.mp3', paths.placeholderPath!);

    const built = await buildFromEnvironment({
      PALA_SECRETS_SOURCE: 'parameters',
      PALA_SPEECH: 'placeholder',
      REPO: 'memory',
      DATA_MODE: 'live',
      DEVICE_API_KEYS: 'pala-dev-1:a-long-enough-test-device-key-0123',
      LOG_LEVEL: 'error',
      LAMBDA_TASK_ROOT: root,
    });
    expect(built.liveSensor).toBe(true);
    const res = await built.app(httpEvent('/status'));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ badge: 'LIVE SENSOR', deliveryMode: 'dry-run', llmProvider: 'template', site: { crop: 'potato' } });
  });

  it('lays out the package as scripts/build-lambda.mjs does, writing only under /tmp', () => {
    expect(lambdaPaths('/var/task')).toEqual({
      dataDir: '/var/task/data',
      modelsDir: '/var/task/models',
      varDir: '/tmp/pala',
      advisoriesPath: '/var/task/assets/advisories.json',
      placeholderPath: '/var/task/assets/placeholder-alert.mp3',
    });
  });
});

describe('the built bundle (scripts/build-lambda.mjs)', () => {
  it('ships every file lambdaPaths names, loads, and answers HTTP and the scheduled event', () => {
    const build = spawnSync(process.execPath, ['scripts/build-lambda.mjs'], { encoding: 'utf8' });
    expect(build.status, build.stderr).toBe(0);
    const root = join(process.cwd(), 'services/api/dist');
    const paths = lambdaPaths(root);
    for (const file of [join(paths.dataDir, 'sites.json'), ...['b0.json', 'm1.json', 'm3.json'].map((m) => join(paths.modelsDir, m)), paths.advisoriesPath!, paths.placeholderPath!]) {
      expect(existsSync(file), file).toBe(true);
    }
    // A child process, as Lambda runs it: CommonJS bundle, no repository files, no AWS credentials.
    const script = `
      const { handler } = require(process.env.LAMBDA_TASK_ROOT + '/lambda.cjs');
      (async () => {
        const status = await handler({ rawPath: '/status', requestContext: { http: { method: 'GET', path: '/status' } }, headers: {} });
        const scheduled = await handler({ pala: 'run-prediction' });
        process.stdout.write(JSON.stringify({ status: status.statusCode, badge: JSON.parse(status.body).badge, scheduled }));
      })().catch((e) => { console.error(e); process.exit(1); });`;
    const run = spawnSync(process.execPath, ['-e', script], {
      cwd: mkdtempSync(join(tmpdir(), 'pala-bundle-')),
      encoding: 'utf8',
      env: { PATH: process.env.PATH, LAMBDA_TASK_ROOT: root, AWS_SHARED_CREDENTIALS_FILE: '/nonexistent', AWS_CONFIG_FILE: '/nonexistent', PALA_SECRETS_SOURCE: 'parameters', REPO: 'memory', DATA_MODE: 'simulated', LOG_LEVEL: 'error' },
    });
    expect(run.status, run.stderr).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual({ status: 200, badge: 'SIMULATED', scheduled: { status: 'skipped', reason: 'not in live sensor mode' } });
  }, 60_000);
});
