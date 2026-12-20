/**
 * Local development server: the same handlers as Lambda, served by Express on PORT (3000),
 * with the prediction scheduler attached.
 *   npm run dev
 */
import { readFileSync } from 'node:fs';
import { SYSTEM_PROMPT, createAlertDrafter, createModel, loadAdvisories } from '@pala/agent';
import { createLogger, findSite, loadConfig, parseSites, thresholdsFor } from '@pala/core';
import { createAudioCache, createDeadLetterLog, createDryRunSender, createSpeechSynthesizer, createStartResponder, createTelegramClient, createTelegramSender } from '@pala/delivery';
import { createMemoryTraceStore } from './services/agent-trace';
import { createExpressApp } from './http/express-adapter';
import { demoSendGuardFor } from './delivery-setup';
import { createMemoryRepo, createRepo } from './repo';
import { loadPredictionSetup } from './prediction-setup';
import { createLocalRuntime } from './runtime';

const config = loadConfig();
const log = createLogger({ component: 'api', level: config.logLevel });

if (config.deviceKeys.size === 0) {
  log.warn('DEVICE_API_KEYS is empty: every POST /readings will be rejected with 401');
}
if (!config.adminApiKey) {
  log.warn('ADMIN_API_KEY is empty: admin routes such as /admin/run-prediction are disabled');
}

const site = findSite(parseSites(JSON.parse(readFileSync('data/sites.json', 'utf8'))), config.siteId);
const table = loadAdvisories();
const llm = config.llmProvider === 'template' ? undefined : () => createModel({ provider: config.llmProvider as 'gemini' | 'bedrock', geminiApiKey: config.geminiApiKey, bedrockRegion: config.awsRegion });
const sender =
  config.deliveryMode === 'live' && config.telegramBotToken && config.telegramChatId
    ? createTelegramSender(createTelegramClient({ token: config.telegramBotToken }), config.telegramChatId)
    : createDryRunSender();
// With live delivery the bot also answers /start (what Pala is, and where the data comes from).
// It stores nothing; it uses its own client so its long poll never delays an alert.
const startResponder =
  sender.mode === 'live' && config.telegramBotToken
    ? createStartResponder({ client: createTelegramClient({ token: config.telegramBotToken }), dataMode: config.dataMode, log })
    : undefined;
const synth = createSpeechSynthesizer({ region: config.pollyRegion });
const demoSendGuard = demoSendGuardFor(config);
log.info('delivery configured', { deliveryMode: sender.mode, llmProvider: config.llmProvider, demoSafe: demoSendGuard ? `${config.demoLiveSendsPerHour} real sends per hour` : 'off', startReplies: startResponder ? 'on' : 'off' });

// The demo controller may only reset the in-memory store, never a DynamoDB table.
const memoryRepo = config.repo === 'memory' ? createMemoryRepo() : undefined;

const runtime = createLocalRuntime({
  config,
  repo: memoryRepo ?? createRepo(config),
  log,
  now: () => new Date(),
  prediction: loadPredictionSetup(config),
  alerting: {
    field: { fieldId: config.fieldId, siteName: site.name, crop: site.crop, advisoryRegion: site.advisoryRegion },
    thresholds: thresholdsFor(site.crop),
    table,
    drafter: createAlertDrafter({ table, systemPrompt: SYSTEM_PROMPT, model: llm }),
    sender,
    synth,
    cache: createAudioCache('var/audio'),
    deadLetter: createDeadLetterLog('var/dead-letter.ndjson'),
    traceStore: createMemoryTraceStore(),
    demoSendGuard,
  },
  demo: {
    site: { lat: site.lat, lon: site.lon },
    replayDir: `data/replays/${site.id}`,
    replayIndexPath: 'docs/REPLAYS.md',
    clearStore: memoryRepo ? () => memoryRepo.clear() : undefined,
  },
});
const server = createExpressApp(runtime.app).listen(config.port, () => {
  log.info('api listening', { port: config.port, repo: config.repo, dataMode: config.dataMode, devices: config.deviceKeys.size });
  startResponder?.start();
});

const shutdown = (signal: string) => {
  log.info('shutting down', { signal });
  runtime.stop();
  startResponder?.stop();
  server.close(() => process.exit(0));
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
