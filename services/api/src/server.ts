/**
 * Local development server: the same handlers as Lambda, served by Express on PORT (3000),
 * with the prediction scheduler attached.
 *   npm run dev
 */
import { createLogger, loadConfig } from '@pala/core';
import { createStartResponder, createTelegramClient } from '@pala/delivery';
import { composeProduct } from './compose';
import { createExpressApp } from './http/express-adapter';
import { createMemoryRepo, createRepo } from './repo';

const config = loadConfig();
const log = createLogger({ component: 'api', level: config.logLevel });

if (config.deviceKeys.size === 0) {
  log.warn('DEVICE_API_KEYS is empty: every POST /readings will be rejected with 401');
}
if (!config.adminApiKey) {
  log.warn('ADMIN_API_KEY is empty: admin routes such as /admin/run-prediction are disabled');
}

// The demo controller may only reset the in-memory store, never a DynamoDB table.
const memoryRepo = config.repo === 'memory' ? createMemoryRepo() : undefined;
const { runtime, sender, demoSafe } = composeProduct({
  config,
  log,
  repo: memoryRepo ?? createRepo(config),
  clearStore: memoryRepo ? () => memoryRepo.clear() : undefined,
});
// With live delivery the bot also answers /start (what Pala is, and where the data comes from).
// It stores nothing; it uses its own client so its long poll never delays an alert.
const startResponder =
  sender.mode === 'live' && config.telegramBotToken
    ? createStartResponder({ client: createTelegramClient({ token: config.telegramBotToken }), dataMode: config.dataMode, log })
    : undefined;
log.info('delivery configured', { deliveryMode: sender.mode, llmProvider: config.llmProvider, demoSafe, startReplies: startResponder ? 'on' : 'off' });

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
