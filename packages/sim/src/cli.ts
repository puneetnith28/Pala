/**
 * Simulator CLI.
 *   npm run sim -- --scenario calm-clear-frost --speed 60
 *   npm run sim -- --scenario wifi-dropout --dry-run
 * Options: --scenario <id> --speed <n|max> --seed <n> --start <ISO UTC sunset> --duration <min>
 *          --device <id> --url <POST url> --dry-run
 */
import { parseArgs } from 'node:util';
import { createLogger, loadConfig } from '@pala/core';
import { generateNight } from './generate';
import { httpSink, runEmissions, stdoutSink } from './runner';
import { SCENARIO_IDS, isScenarioId } from './scenarios';

const DEFAULT_NIGHT_MIN = 810; // about 13.5 h, a December night in north India
const DEFAULT_URL = 'http://localhost:3000/readings';

/** Yesterday at 12:00 UTC (17:30 IST), close to a December sunset: always in the past. */
function defaultStart(now: Date = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1, 12, 0, 0));
  return d.toISOString();
}

export function findDeviceKey(deviceKeys: ReadonlyMap<string, string>, deviceId: string): string | undefined {
  for (const [key, id] of deviceKeys) if (id === deviceId) return key;
  return undefined;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      scenario: { type: 'string' },
      speed: { type: 'string', default: '60' },
      seed: { type: 'string', default: '1' },
      start: { type: 'string' },
      duration: { type: 'string', default: String(DEFAULT_NIGHT_MIN) },
      device: { type: 'string' },
      url: { type: 'string', default: DEFAULT_URL },
      'dry-run': { type: 'boolean', default: false },
    },
  });

  const scenario = values.scenario ?? '';
  if (!isScenarioId(scenario)) {
    throw new Error(`--scenario must be one of: ${SCENARIO_IDS.join(', ')}`);
  }
  const config = loadConfig();
  const deviceId = values.device ?? `sim-${config.siteId}`;
  const dryRun = values['dry-run'] ?? false;
  const speed = values.speed === 'max' || dryRun ? Number.POSITIVE_INFINITY : Number(values.speed);
  const seed = Number(values.seed);
  const durationMin = Number(values.duration);
  if (!Number.isInteger(seed)) throw new Error('--seed must be an integer');
  if (!Number.isInteger(durationMin) || durationMin < 1) throw new Error('--duration must be a positive integer');
  if (!(speed > 0)) throw new Error('--speed must be a positive number or "max"');

  const emissions = generateNight({
    scenario,
    startTs: values.start ? new Date(values.start).toISOString() : defaultStart(),
    durationMin,
    seed,
    deviceId,
  });

  const log = createLogger({ component: 'sim', level: config.logLevel });
  let sink = stdoutSink();
  if (!dryRun) {
    const key = findDeviceKey(config.deviceKeys, deviceId);
    if (!key) throw new Error(`No key for device "${deviceId}" in DEVICE_API_KEYS`);
    sink = httpSink(values.url ?? DEFAULT_URL, key);
  }
  log.info('simulation started', { scenario, deviceId, seed, speed: values.speed, dryRun, readings: emissions.length });
  const summary = await runEmissions(emissions, { speed, sink });
  log.info('simulation finished', { scenario, deviceId, ...summary });
}

const isEntryPoint = process.argv[1]?.endsWith('cli.ts');
if (isEntryPoint) {
  main().catch((err: unknown) => {
    process.stderr.write(`sim: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  });
}
