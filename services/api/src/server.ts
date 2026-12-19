/**
 * Local development server: the same handlers as Lambda, served by Express on PORT (3000),
 * with the prediction scheduler attached.
 *   npm run dev
 */
import { createLogger, loadConfig } from '@pala/core';
import { createExpressApp } from './http/express-adapter';
import { createRepo } from './repo';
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

const runtime = createLocalRuntime({ config, repo: createRepo(config), log, now: () => new Date(), prediction: loadPredictionSetup(config) });
const server = createExpressApp(runtime.app).listen(config.port, () => {
  log.info('api listening', { port: config.port, repo: config.repo, dataMode: config.dataMode, devices: config.deviceKeys.size });
});

const shutdown = (signal: string) => {
  log.info('shutting down', { signal });
  runtime.stop();
  server.close(() => process.exit(0));
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
