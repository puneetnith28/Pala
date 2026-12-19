/**
 * Replay CLI: replays a historic night from an hourly CSV, labelled source=replay.
 *   npm run replay -- --file data/replays/farrukhabad/2023-01-16.csv --speed 60
 *   npm run replay -- --site farrukhabad --night 2023-01-16 --dry-run
 * Options: --file <csv> | (--site <id> --night <YYYY-MM-DD>), --from/--to <ISO UTC>,
 *          --device <id>, --speed <n|max>, --url <POST url>, --dry-run
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { createLogger, loadConfig } from '@pala/core';
import { findDeviceKey } from './cli';
import { buildReplay, parseHourlyCsv } from './replay';
import { httpSink, runEmissions, stdoutSink } from './runner';

const DEFAULT_URL = 'http://localhost:3000/readings';
const NIGHT_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SITE_PATTERN = /^[a-z0-9-]+$/;

export function replayPath(site: string, night: string): string {
  if (!SITE_PATTERN.test(site)) throw new Error('--site must be lowercase letters, digits and dashes');
  if (!NIGHT_PATTERN.test(night)) throw new Error('--night must look like YYYY-MM-DD');
  return `data/replays/${site}/${night}.csv`;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      file: { type: 'string' },
      site: { type: 'string' },
      night: { type: 'string' },
      from: { type: 'string' },
      to: { type: 'string' },
      device: { type: 'string' },
      speed: { type: 'string', default: '60' },
      url: { type: 'string', default: DEFAULT_URL },
      'dry-run': { type: 'boolean', default: false },
    },
  });
  const config = loadConfig();
  const site = values.site ?? config.siteId;
  const file = values.file ?? (values.night ? replayPath(site, values.night) : undefined);
  if (!file) throw new Error('Provide --file <csv> or --night <YYYY-MM-DD> (with optional --site)');

  const dryRun = values['dry-run'] ?? false;
  const speed = values.speed === 'max' || dryRun ? Number.POSITIVE_INFINITY : Number(values.speed);
  if (!(speed > 0)) throw new Error('--speed must be a positive number or "max"');
  const deviceId = values.device ?? `replay-${site}`;

  const emissions = buildReplay({
    rows: parseHourlyCsv(readFileSync(file, 'utf8')),
    deviceId,
    fromTs: values.from,
    toTs: values.to,
  });
  if (emissions.length === 0) throw new Error('No replay readings in the selected window');

  let sink = stdoutSink();
  if (!dryRun) {
    const key = findDeviceKey(config.deviceKeys, deviceId);
    if (!key) throw new Error(`No key for device "${deviceId}" in DEVICE_API_KEYS`);
    sink = httpSink(values.url ?? DEFAULT_URL, key);
  }
  const log = createLogger({ component: 'replay', level: config.logLevel });
  log.info('replay started', { file, deviceId, readings: emissions.length, dryRun });
  const summary = await runEmissions(emissions, { speed, sink });
  log.info('replay finished', { file, deviceId, ...summary });
}

if (process.argv[1]?.endsWith('replay-cli.ts')) {
  main().catch((err: unknown) => {
    process.stderr.write(`replay: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  });
}
