/**
 * Local development server: the same handlers as Lambda, served by Express on PORT (3000).
 *   npm run dev
 */
import { createLogger, loadConfig } from '@pala/core';
import { createApp } from './app';
import { createExpressApp } from './http/express-adapter';
import { createRepo } from './repo';

const config = loadConfig();
const log = createLogger({ component: 'api', level: config.logLevel });

if (config.deviceKeys.size === 0) {
  log.warn('DEVICE_API_KEYS is empty: every POST /readings will be rejected with 401');
}

const repo = createRepo(config);
const app = createApp({ repo, deviceKeys: config.deviceKeys, defaultFieldId: config.fieldId, now: () => new Date(), log });
const server = createExpressApp(app).listen(config.port, () => {
  log.info('api listening', { port: config.port, repo: config.repo, dataMode: config.dataMode, devices: config.deviceKeys.size });
});

const shutdown = (signal: string) => {
  log.info('shutting down', { signal });
  server.close(() => process.exit(0));
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
