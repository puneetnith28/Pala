/**
 * AWS Lambda entry point (also used by `sam local start-api`). It builds the same product as the
 * local server (see compose.ts) once per container and reuses it. Two kinds of event arrive:
 * - API Gateway HTTP events, answered by the router;
 * - the EventBridge Scheduler event `{ "pala": "run-prediction" }`, which makes one wall-clock
 *   prediction run (live sensor mode only; the in-process timer of the local server does this).
 */
import { join } from 'node:path';
import { type Logger, createLogger, loadConfig } from '@pala/core';
import { type ProductPaths, composeProduct } from './compose';
import { S3Client } from '@aws-sdk/client-s3';
import { type AudioCache, type DeadLetterLog, createS3AudioCache } from '@pala/delivery';
import type { Handler, HttpEvent, HttpResult } from './http/types';
import { createRepo } from './repo';
import type { LocalRuntime } from './runtime';
import { createSsmReader, resolveSecrets } from './secrets';

export const SCHEDULED_PREDICTION = 'run-prediction';

export interface ScheduledPredictionEvent {
  pala: typeof SCHEDULED_PREDICTION;
}

export interface ScheduledResult {
  status: 'ran' | 'skipped';
  reason?: string;
}

export function isScheduledPrediction(event: unknown): event is ScheduledPredictionEvent {
  return typeof event === 'object' && event !== null && (event as { pala?: unknown }).pala === SCHEDULED_PREDICTION;
}

export const MIN_DEPLOYED_READ_KEY_LENGTH = 16;

/** Files inside the deployment package (laid out by scripts/build-lambda.mjs); only /tmp is writable. */
export function lambdaPaths(root: string): ProductPaths {
  return {
    dataDir: join(root, 'data'),
    modelsDir: join(root, 'models'),
    varDir: '/tmp/pala',
    advisoriesPath: join(root, 'assets', 'advisories.json'),
    placeholderPath: join(root, 'assets', 'placeholder-alert.mp3'),
  };
}

/**
 * Dead letters as error log lines, which CloudWatch Logs keeps (and the template's error alarm
 * counts). The failed alert itself, with per-channel status, is stored in DynamoDB as well.
 */
export function createLogDeadLetterLog(log: Logger): DeadLetterLog {
  return { record: (entry) => log.error('delivery dead letter', { ...entry }) };
}

/**
 * s3 (deployed): clips in the AUDIO_BUCKET bucket, so any container can serve any clip.
 * tmp (sam local, which has no real S3): this container's /tmp, which another container cannot see.
 */
export function audioCacheFor(env: Readonly<Record<string, string | undefined>>, region: string): AudioCache | undefined {
  if (env.PALA_AUDIO_STORE === 'tmp') return undefined; // composeProduct's default: varDir/audio
  const bucket = env.AUDIO_BUCKET?.trim();
  if (!bucket) throw new Error('AUDIO_BUCKET is required unless PALA_AUDIO_STORE=tmp');
  return createS3AudioCache({ bucket, client: new S3Client({ region }) });
}

export interface Built {
  app: Handler;
  runtime: Pick<LocalRuntime, 'idle' | 'runScheduled'>;
  log: Logger;
  liveSensor: boolean;
}

/** Cold start: secrets from SSM (if configured), then configuration, then the product. */
export async function buildFromEnvironment(env: Readonly<Record<string, string | undefined>> = process.env): Promise<Built> {
  const region = env.AWS_REGION ?? 'ap-south-1';
  const secrets = await resolveSecrets(env, createSsmReader(region));
  // The DynamoDB Local endpoint reaches only the table client, through the configuration. Setting
  // AWS_ENDPOINT_URL itself would send Polly, SSM and Bedrock calls to DynamoDB Local as well.
  const config = loadConfig({ ...secrets.env, AWS_ENDPOINT_URL: env.PALA_DDB_ENDPOINT });
  // A deployed API is public: its reads must never be open.
  if (!config.readApiKey) throw new Error('READ_API_KEY is required in the Lambda (SSM parameter read-api-key, or ReadApiKey for sam local)');
  // The API is internet-facing in every data mode, so the read key's minimum length applies to all.
  if (config.readApiKey.length < MIN_DEPLOYED_READ_KEY_LENGTH) throw new Error(`READ_API_KEY must be at least ${MIN_DEPLOYED_READ_KEY_LENGTH} characters in the Lambda`);
  const log = createLogger({ component: 'lambda', level: config.logLevel });
  // Names only. Unused secrets may be absent on purpose; a missing device key rejects every reading.
  if (secrets.notInSsm.length > 0) log.warn('parameters not found in SSM', { variables: secrets.notInSsm.join(',') });
  const { runtime, sender } = composeProduct({
    config,
    log,
    repo: createRepo(config),
    paths: lambdaPaths(env.LAMBDA_TASK_ROOT ?? process.cwd()),
    scheduling: 'external',
    speech: env.PALA_SPEECH === 'placeholder' ? 'placeholder' : 'auto',
    deadLetter: createLogDeadLetterLog(log),
    audioCache: audioCacheFor(env, region),
  });
  log.info('lambda ready', { dataMode: config.dataMode, deliveryMode: sender.mode, llmProvider: config.llmProvider, filledFromParameterStore: secrets.fromSsm.length });
  return { app: runtime.app, runtime, log, liveSensor: config.dataMode === 'live' };
}

export function createLambdaHandler(build: () => Promise<Built>) {
  let built: Promise<Built> | undefined;
  const ready = (): Promise<Built> => {
    // A failed cold start is not cached: the next invocation tries again.
    built ??= build().catch((err: unknown) => {
      built = undefined;
      throw err;
    });
    return built;
  };

  async function handle(event: ScheduledPredictionEvent): Promise<ScheduledResult>;
  async function handle(event: HttpEvent): Promise<HttpResult>;
  async function handle(event: HttpEvent | ScheduledPredictionEvent): Promise<HttpResult | ScheduledResult> {
    const { app, runtime, log, liveSensor } = await ready();
    if (isScheduledPrediction(event)) {
      if (!liveSensor) {
        // Simulated and replayed nights run on data time, driven by ingest; a wall-clock run would
        // predict for a night that has no readings.
        log.warn('scheduled prediction skipped: not in live sensor mode');
        return { status: 'skipped', reason: 'not in live sensor mode' };
      }
      await runtime.runScheduled(new Date().toISOString());
      // Counted by the template's heartbeat metric: a live stack that stops logging this is alarmed.
      log.info('scheduled prediction ran');
      return { status: 'ran' };
    }
    const result = await app(event);
    // Ingest may have started a prediction run (and alerting); Lambda freezes the container as
    // soon as the handler returns, so finish that work first.
    await runtime.idle();
    return result;
  }
  return handle;
}

export const handler = createLambdaHandler(() => buildFromEnvironment());
