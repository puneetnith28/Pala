/**
 * Smoke runner: proves scripts can load shared code and configuration.
 * Usage: npm run hello
 */
import { PALA_CORE_VERSION, createLogger, dataModeBadge, loadConfig } from '@pala/core';

const config = loadConfig();
const log = createLogger({ component: 'hello', level: config.logLevel });

log.info('pala workspace ready', {
  coreVersion: PALA_CORE_VERSION,
  dataMode: config.dataMode,
  badge: dataModeBadge(config.dataMode),
  repo: config.repo,
  llmProvider: config.llmProvider,
  devicesConfigured: config.deviceKeys.size,
});
