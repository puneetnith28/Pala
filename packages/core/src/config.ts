import { z } from 'zod';

/**
 * Single source of runtime configuration. Business code must read settings from here,
 * never from process.env directly, so local stand-ins can be swapped for AWS by config only.
 */

export const DATA_MODES = ['live', 'simulated', 'replay'] as const;
export type DataMode = (typeof DATA_MODES)[number];

export const LLM_PROVIDERS = ['template', 'gemini', 'bedrock'] as const;
export type LlmProvider = (typeof LLM_PROVIDERS)[number];

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

const optionalString = z
  .string()
  .trim()
  .transform((v) => (v === '' ? undefined : v))
  .optional();

const EnvSchema = z
  .object({
    DATA_MODE: z.enum(DATA_MODES).default('simulated'),
    AWS_REGION: z.string().trim().min(1).default('ap-south-1'),
    AWS_ENDPOINT_URL: optionalString.pipe(z.url().optional()),
    DDB_TABLE: z.string().trim().min(1).default('pala'),
    REPO: z.enum(['memory', 'ddb']).default('memory'),
    POLLY_REGION: z.string().trim().min(1).default('us-east-1'),
    LLM_PROVIDER: z.enum(LLM_PROVIDERS).default('template'),
    GEMINI_API_KEY: optionalString,
    TELEGRAM_BOT_TOKEN: optionalString,
    TELEGRAM_CHAT_ID: optionalString.pipe(z.string().regex(/^-?\d{1,20}$/, 'must be a numeric chat id').optional()),
    /** dry-run (default) logs messages instead of sending; live sends through Telegram. */
    DELIVERY_MODE: z.enum(['dry-run', 'live']).default('dry-run'),
    /** Demo-safe mode: real sends allowed per hour while playing simulated or replayed nights. */
    DEMO_LIVE_SENDS_PER_HOUR: z.coerce.number().int().min(0).max(20).default(3),
    DEVICE_API_KEYS: z.string().default(''),
    ADMIN_API_KEY: optionalString,
    /** When set, every GET route except /health needs it in x-read-key (the dashboard's server sends it). */
    READ_API_KEY: optionalString,
    SITE_ID: z.string().trim().min(1).default('farrukhabad'),
    FIELD_ID: z.string().trim().min(1).default('field-1'),
    DEVICE_ID: optionalString,
    FORECAST_SOURCE: z.enum(['live', 'fixture']).default('live'),
    FORECAST_FIXTURE: optionalString,
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  })
  .superRefine((env, ctx) => {
    if (env.FORECAST_SOURCE === 'fixture' && !env.FORECAST_FIXTURE) {
      ctx.addIssue({ code: 'custom', path: ['FORECAST_FIXTURE'], message: 'is required when FORECAST_SOURCE=fixture' });
    }
    if (env.DELIVERY_MODE === 'live' && (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID)) {
      ctx.addIssue({ code: 'custom', path: ['DELIVERY_MODE'], message: 'live delivery requires TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID' });
    }
    if (env.LLM_PROVIDER === 'gemini' && !env.GEMINI_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['GEMINI_API_KEY'],
        message: 'is required when LLM_PROVIDER=gemini',
      });
    }
  });

export interface Config {
  readonly dataMode: DataMode;
  readonly awsRegion: string;
  readonly awsEndpointUrl?: string;
  readonly ddbTable: string;
  readonly repo: 'memory' | 'ddb';
  readonly pollyRegion: string;
  readonly llmProvider: LlmProvider;
  readonly geminiApiKey?: string;
  readonly telegramBotToken?: string;
  readonly telegramChatId?: string;
  readonly deliveryMode: 'dry-run' | 'live';
  /** Demo-safe budget of real sends per hour on simulated or replayed data (0 sends none). */
  readonly demoLiveSendsPerHour: number;
  /** Maps an API key to the single device it authenticates. */
  readonly deviceKeys: ReadonlyMap<string, string>;
  readonly adminApiKey?: string;
  readonly readApiKey?: string;
  readonly siteId: string;
  readonly fieldId: string;
  /** The device whose readings feed the field's predictions. */
  readonly deviceId: string;
  /** `live` (with disk cache and stale fallback) or a recorded `fixture` for offline demos. */
  readonly forecastSource: 'live' | 'fixture';
  readonly forecastFixture?: string;
  readonly port: number;
  readonly logLevel: 'debug' | 'info' | 'warn' | 'error';
}

/** Parses `deviceId:key,deviceId:key` into key -> deviceId. Error messages never include keys. */
/** Keys guarding a live sensor and the admin routes must resist guessing (the API has no lockout). */
export const MIN_LIVE_KEY_LENGTH = 16;
const PLACEHOLDER = /replace-with/i;

/**
 * Refuses the placeholder keys shipped in .env.example in every mode, and short keys with a live
 * sensor. Simulated and replay demos may use short local keys. Messages never include a key.
 */
function checkKeyStrength(deviceKeys: Map<string, string>, adminKey: string | undefined, mode: DataMode, readKey?: string): Map<string, string> {
  for (const [key, deviceId] of deviceKeys) {
    if (PLACEHOLDER.test(key)) throw new ConfigError(`DEVICE_API_KEYS: the key for ${deviceId} is still the .env.example placeholder`);
    if (mode === 'live' && key.length < MIN_LIVE_KEY_LENGTH) throw new ConfigError(`DEVICE_API_KEYS: the key for ${deviceId} must be at least ${MIN_LIVE_KEY_LENGTH} characters with a live sensor`);
  }
  if (adminKey !== undefined) {
    if (PLACEHOLDER.test(adminKey)) throw new ConfigError('ADMIN_API_KEY is still a placeholder');
    if (mode === 'live' && adminKey.length < MIN_LIVE_KEY_LENGTH) throw new ConfigError(`ADMIN_API_KEY must be at least ${MIN_LIVE_KEY_LENGTH} characters with a live sensor`);
  }
  if (readKey !== undefined) {
    if (PLACEHOLDER.test(readKey)) throw new ConfigError('READ_API_KEY is still a placeholder');
    if (mode === 'live' && readKey.length < MIN_LIVE_KEY_LENGTH) throw new ConfigError(`READ_API_KEY must be at least ${MIN_LIVE_KEY_LENGTH} characters with a live sensor`);
  }
  return deviceKeys;
}

function parseDeviceKeys(raw: string): Map<string, string> {
  const entries = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const keys = new Map<string, string>();
  entries.forEach((entry, index) => {
    const sep = entry.indexOf(':');
    const deviceId = sep > 0 ? entry.slice(0, sep).trim() : '';
    const key = sep > 0 ? entry.slice(sep + 1).trim() : '';
    if (!deviceId || !key) {
      throw new ConfigError(`DEVICE_API_KEYS entry #${index + 1} must look like deviceId:key`);
    }
    if (keys.has(key)) {
      throw new ConfigError(`DEVICE_API_KEYS entry #${index + 1} reuses a key from another device`);
    }
    keys.set(key, deviceId);
  });
  return keys;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    // Report only field names and rule messages; never the offending values (they may be secrets).
    const lines = parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
    throw new ConfigError(`Invalid configuration:\n  ${lines.join('\n  ')}`);
  }
  const e = parsed.data;
  return Object.freeze({
    dataMode: e.DATA_MODE,
    awsRegion: e.AWS_REGION,
    awsEndpointUrl: e.AWS_ENDPOINT_URL,
    ddbTable: e.DDB_TABLE,
    repo: e.REPO,
    pollyRegion: e.POLLY_REGION,
    llmProvider: e.LLM_PROVIDER,
    geminiApiKey: e.GEMINI_API_KEY,
    telegramBotToken: e.TELEGRAM_BOT_TOKEN,
    telegramChatId: e.TELEGRAM_CHAT_ID,
    deliveryMode: e.DELIVERY_MODE,
    demoLiveSendsPerHour: e.DEMO_LIVE_SENDS_PER_HOUR,
    deviceKeys: checkKeyStrength(parseDeviceKeys(e.DEVICE_API_KEYS), e.ADMIN_API_KEY, e.DATA_MODE, e.READ_API_KEY),
    adminApiKey: e.ADMIN_API_KEY,
    readApiKey: e.READ_API_KEY,
    siteId: e.SITE_ID,
    fieldId: e.FIELD_ID,
    deviceId: e.DEVICE_ID ?? defaultDeviceId(e.DATA_MODE, e.SITE_ID),
    forecastSource: e.FORECAST_SOURCE,
    forecastFixture: e.FORECAST_FIXTURE,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
  });
}

/** Device naming convention per data source: the probe, the simulator, or the replay engine. */
export function defaultDeviceId(mode: DataMode, siteId: string): string {
  if (mode === 'live') return 'pala-dev-1';
  return mode === 'simulated' ? `sim-${siteId}` : `replay-${siteId}`;
}

/** The badge the UI must always show for the active data source (see docs/PROVENANCE.md). */
export function dataModeBadge(mode: DataMode): 'LIVE SENSOR' | 'SIMULATED' | 'REPLAY' {
  switch (mode) {
    case 'live':
      return 'LIVE SENSOR';
    case 'simulated':
      return 'SIMULATED';
    case 'replay':
      return 'REPLAY';
  }
}

export interface AwsClientConfig {
  region: string;
  endpoint?: string;
}

/** AWS SDK v3 client options, with the optional local endpoint override applied. */
export function awsClientConfig(cfg: Config, region: string = cfg.awsRegion): AwsClientConfig {
  return cfg.awsEndpointUrl ? { region, endpoint: cfg.awsEndpointUrl } : { region };
}
