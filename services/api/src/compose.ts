/**
 * Builds the whole product (ingest, prediction, alert drafting, speech, delivery, dashboard
 * routes) from configuration. The local server and the Lambda entry point both use it, so the
 * deployed function runs exactly what `npm run dev` runs; only file locations and scheduling differ.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SYSTEM_PROMPT, createAlertDrafter, createModel, loadAdvisories } from '@pala/agent';
import { type Config, type Logger, findSite, parseSites, thresholdsFor } from '@pala/core';
import { type AudioCache, type DeadLetterLog, type Sender, createAudioCache, createDeadLetterLog, createDryRunSender, createPlaceholderSynthesizer, createSpeechSynthesizer, createTelegramClient, createTelegramSender } from '@pala/delivery';
import { demoSendGuardFor } from './delivery-setup';
import { loadPredictionSetup } from './prediction-setup';
import type { Repo } from './repo/repo';
import { type LocalRuntime, createLocalRuntime } from './runtime';
import { createMemoryTraceStore } from './services/agent-trace';

/** Where the product reads its bundled files and writes its working files. */
export interface ProductPaths {
  /** Holds sites.json and replays/ (the repository's data/ folder). */
  dataDir: string;
  /** Holds b0.json, m1.json and m3.json. */
  modelsDir: string;
  /** Writable: forecast cache, audio cache and the dead-letter log. */
  varDir: string;
  /** Defaults to the copy inside @pala/agent. */
  advisoriesPath?: string;
  /** Defaults to the copy inside @pala/delivery. */
  placeholderPath?: string;
  /** Labels for the demo page's replay list; optional. */
  replayIndexPath?: string;
}

export const LOCAL_PATHS: ProductPaths = { dataDir: 'data', modelsDir: 'models', varDir: 'var', replayIndexPath: 'docs/REPLAYS.md' };

export interface Product {
  runtime: LocalRuntime;
  sender: Sender;
  /** For the start-up log line: the demo-safe send budget, or 'off'. */
  demoSafe: string;
}

/** Live Telegram delivery only when asked for and fully configured; otherwise a dry run. */
export function senderFor(config: Pick<Config, 'deliveryMode' | 'telegramBotToken' | 'telegramChatId'>): Sender {
  return config.deliveryMode === 'live' && config.telegramBotToken && config.telegramChatId
    ? createTelegramSender(createTelegramClient({ token: config.telegramBotToken }), config.telegramChatId)
    : createDryRunSender();
}

export function composeProduct(opts: {
  config: Config;
  log: Logger;
  repo: Repo;
  paths?: ProductPaths;
  scheduling?: 'in-process' | 'external';
  /**
   * auto: Amazon Polly when AWS credentials are found, else the labelled placeholder tone.
   * placeholder: always the tone (sam local, whose dummy credentials cannot call Polly).
   */
  speech?: 'auto' | 'placeholder';
  /**
   * Where failed sends are recorded. Default: an NDJSON file under varDir. The Lambda passes a
   * log-based one, because its /tmp disappears with the container.
   */
  deadLetter?: DeadLetterLog;
  /** Where clips are kept. Default: a directory under varDir. The deployed Lambda passes S3. */
  audioCache?: AudioCache;
  /** Empties the store; offered only for the in-memory store, so a demo reset never wipes a table. */
  clearStore?: () => Promise<void>;
}): Product {
  const { config, log, repo } = opts;
  const paths = opts.paths ?? LOCAL_PATHS;
  const site = findSite(parseSites(JSON.parse(readFileSync(join(paths.dataDir, 'sites.json'), 'utf8'))), config.siteId);
  const table = paths.advisoriesPath ? loadAdvisories(paths.advisoriesPath) : loadAdvisories();
  const llm = config.llmProvider === 'template' ? undefined : () => createModel({ provider: config.llmProvider as 'gemini' | 'bedrock', geminiApiKey: config.geminiApiKey, bedrockRegion: config.awsRegion });
  const sender = senderFor(config);
  const demoSendGuard = demoSendGuardFor(config);

  const runtime = createLocalRuntime({
    config,
    repo,
    log,
    now: () => new Date(),
    scheduling: opts.scheduling,
    prediction: loadPredictionSetup(config, { sitesPath: join(paths.dataDir, 'sites.json'), modelsDir: paths.modelsDir, cacheDir: join(paths.varDir, 'cache') }),
    alerting: {
      field: { fieldId: config.fieldId, siteName: site.name, crop: site.crop, advisoryRegion: site.advisoryRegion },
      thresholds: thresholdsFor(site.crop),
      table,
      drafter: createAlertDrafter({ table, systemPrompt: SYSTEM_PROMPT, model: llm }),
      sender,
      synth: opts.speech === 'placeholder' ? createPlaceholderSynthesizer(paths.placeholderPath) : createSpeechSynthesizer({ region: config.pollyRegion, placeholderPath: paths.placeholderPath }),
      cache: opts.audioCache ?? createAudioCache(join(paths.varDir, 'audio')),
      deadLetter: opts.deadLetter ?? createDeadLetterLog(join(paths.varDir, 'dead-letter.ndjson')),
      traceStore: createMemoryTraceStore(),
      demoSendGuard,
    },
    demo: {
      site: { lat: site.lat, lon: site.lon },
      replayDir: join(paths.dataDir, 'replays', site.id),
      replayIndexPath: paths.replayIndexPath,
      clearStore: opts.clearStore,
    },
  });
  return { runtime, sender, demoSafe: demoSendGuard ? `${config.demoLiveSendsPerHour} real sends per hour` : 'off' };
}
