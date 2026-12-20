/**
 * Smoke test for the local AWS stack (`npm run aws:local`): the Lambda behind `sam local
 * start-api`, with DynamoDB Local as its store. Nothing touches AWS.
 *
 *   npm run aws:local:smoke                # readings, the Lambda's prediction runs, routes, table
 *   npm run aws:local:smoke -- --restart   # also restart DynamoDB Local and read everything back
 *
 * 1. Posts the first six hours of a SIMULATED frost night through the Lambda (POST /readings),
 *    signed with the local device key, exactly as the probe would.
 * 2. The Lambda itself runs the prediction + alert cycle as data time crosses each 30-minute
 *    boundary (simulated mode), with the stack's dry-run delivery: nothing is sent to Telegram.
 * 3. Reads back through the Lambda (GET /readings/latest, /predictions/latest, /alerts) and
 *    straight from DynamoDB Local, counting the night's readings, predictions and alerts there.
 *    For a night stored by an earlier run the readings are duplicates and start no new runs.
 *
 * Reads PALA_LOCAL_API_URL (default http://127.0.0.1:3002) and PALA_LOCAL_DDB_URL (default
 * http://localhost:8000). Exits non-zero on the first failed check.
 */
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { QueryCommand } from '@aws-sdk/lib-dynamodb';
import { loadConfig, nightWindow } from '@pala/core';
import { generateNight } from '@pala/sim';
import { createDocumentClient } from '../services/api/src/repo/dynamo-repo';
import { currentEvening } from '../services/api/src/services/demo';
import { loadPredictionSetup } from '../services/api/src/prediction-setup';

const API = (process.env.PALA_LOCAL_API_URL ?? 'http://127.0.0.1:3002').replace(/\/+$/, '');
const DDB = process.env.PALA_LOCAL_DDB_URL ?? 'http://localhost:8000';
const DEVICE_ID = 'sim-farrukhabad';
/** Local-only key, matching scripts/aws-local.sh; not a secret. */
const DEVICE_KEY = process.env.PALA_LOCAL_DEVICE_KEY ?? 'local-sam-device-key';
/** Local-only read key, matching scripts/aws-local.sh; not a secret. */
const READ_KEY = process.env.PALA_LOCAL_READ_KEY ?? 'local-sam-read-key';
const TABLE = 'pala';
const HOURS_OF_DATA = 6;
const RUN_EVERY_MIN = 30;

class SmokeError extends Error {}
function check(ok: boolean, what: string): void {
  if (!ok) throw new SmokeError(`FAIL ${what}`);
  console.log(`  ok  ${what}`);
}

async function api(method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; json: any }> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method,
      headers: body ? { 'content-type': 'application/json', 'x-api-key': DEVICE_KEY } : { 'x-read-key': READ_KEY },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new SmokeError(`cannot reach ${API}: is npm run aws:local running?`);
  }
  return { status: res.status, json: await res.json().catch(() => undefined) };
}

// Dummy credentials: DynamoDB Local runs with -sharedDb, so any key reads the same data.
process.env.AWS_ACCESS_KEY_ID = 'local';
process.env.AWS_SECRET_ACCESS_KEY = 'local';
const config = loadConfig({
  DATA_MODE: 'simulated',
  REPO: 'ddb',
  DDB_TABLE: TABLE,
  AWS_ENDPOINT_URL: DDB,
  AWS_REGION: 'us-east-1',
  DEVICE_ID,
  DEVICE_API_KEYS: `${DEVICE_ID}:${DEVICE_KEY}`,
  ADMIN_API_KEY: 'local-smoke-admin-key',
  DELIVERY_MODE: 'dry-run',
  LOG_LEVEL: 'warn',
});
const doc = createDocumentClient(config);

/** Items under `pk` whose sort key is `${prefix}${from}` … `${prefix}${to}` (ISO times sort as text). */
async function countItems(pk: string, prefix: string, from = '', to = '\uffff'): Promise<number> {
  let count = 0;
  let start: Record<string, unknown> | undefined;
  do {
    const out = await doc.send(
      new QueryCommand({
        TableName: TABLE,
        KeyConditionExpression: 'PK = :pk AND SK BETWEEN :lo AND :hi',
        ExpressionAttributeValues: { ':pk': pk, ':lo': prefix + from, ':hi': prefix + to },
        Select: 'COUNT',
        ExclusiveStartKey: start,
      }),
    );
    count += out.Count ?? 0;
    start = out.LastEvaluatedKey;
  } while (start);
  return count;
}

async function readBack(): Promise<void> {
  const latest = await api('GET', `/readings/latest?deviceId=${DEVICE_ID}&limit=5`);
  check(latest.status === 200 && latest.json.items.length > 0, `GET /readings/latest: 200, newest reading ${latest.json?.items.at(-1)?.ts}`);
  const prediction = await api('GET', `/predictions/latest?fieldId=${config.fieldId}`);
  check(prediction.status === 200 && !!prediction.json?.predictedAtTs, `GET /predictions/latest: 200, run at ${prediction.json?.predictedAtTs}, risk ${prediction.json?.risk}, min ${prediction.json?.predictedMinC} °C`);
  const alerts = await api('GET', `/alerts?fieldId=${config.fieldId}&limit=20`);
  const items: { ts: string; kind?: string; severity: string; delivery: string }[] = alerts.json?.items ?? [];
  check(alerts.status === 200 && items.length > 0, `GET /alerts: 200, ${items.length} alerts: ${[...items].reverse().map((a) => `${a.kind}/${a.severity}`).join(', ')}`);
  check(items.every((a) => a.delivery === 'dry-run'), 'every alert is a dry run (nothing sent to Telegram)');
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { restart: { type: 'boolean', default: false } } });
  console.log(`Local AWS stack smoke test: API ${API}, DynamoDB Local ${DDB}`);

  const health = await api('GET', '/health');
  check(health.status === 200 && health.json?.status === 'ok', 'GET /health through sam local: 200');

  // The latest night that has begun: alerting reads history newest first, so posting a night older
  // than one already stored would look like a new night on every run.
  const evening = currentEvening(new Date());
  const site = loadPredictionSetup(config).site;
  const window = nightWindow(evening, site.lat, site.lon);
  const emissions = generateNight({ scenario: 'calm-clear-frost', startTs: window.sunsetTs, durationMin: HOURS_OF_DATA * 60, seed: 4, deviceId: DEVICE_ID });
  console.log(`Posting ${emissions.length} SIMULATED readings for the night of ${evening} through the Lambda...`);
  const statuses: Record<string, number> = {};
  const t0 = Date.now();
  for (const e of emissions) {
    const { status } = await api('POST', '/readings', e.payload);
    statuses[status] = (statuses[status] ?? 0) + 1;
  }
  // 202 is a new reading; 200 is a duplicate from an earlier smoke run of the same night.
  check((statuses['202'] ?? 0) + (statuses['200'] ?? 0) === emissions.length, `POST /readings: ${JSON.stringify(statuses)} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const again = await api('POST', '/readings', emissions[0]!.payload);
  check(again.status === 200 && again.json?.duplicate === true, 'POST /readings of a reading already stored: 200 duplicate (stored once)');
  const bad = await fetch(`${API}/readings`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': 'wrong' }, body: JSON.stringify(emissions[0]!.payload) });
  check(bad.status === 401, 'POST /readings with a wrong device key: 401');

  const firstReadingTs = emissions[0]!.payload.ts;
  const lastReadingTs = emissions.at(-1)!.payload.ts;
  const freshNight = statuses['202'] === emissions.length;
  // The Lambda runs once per 30-minute bucket of data time that the night's readings enter.
  const buckets = new Set(emissions.map((e) => Math.floor(Date.parse(e.payload.ts) / (RUN_EVERY_MIN * 60_000)))).size;
  console.log('Reading back through the Lambda:');
  await readBack();

  console.log(`Reading the table directly in DynamoDB Local (the night ${firstReadingTs} → ${lastReadingTs}):`);
  const readings = await countItems(`DEV#${DEVICE_ID}`, 'R#', firstReadingTs, lastReadingTs);
  const predictions = await countItems(`FIELD#${config.fieldId}`, 'P#', firstReadingTs, lastReadingTs);
  const alertItems = await countItems(`FIELD#${config.fieldId}`, 'A#', firstReadingTs, lastReadingTs);
  check(readings === emissions.length, `table ${TABLE}: ${readings} reading items (R#) for ${DEVICE_ID} this night`);
  if (freshNight) {
    check(predictions === buckets, `table ${TABLE}: ${predictions} prediction items (P#) this night, one per ${RUN_EVERY_MIN}-minute bucket (${buckets}), made by the Lambda`);
  } else {
    check(predictions > 0, `table ${TABLE}: ${predictions} prediction items (P#) this night (stored by an earlier run; duplicates start no new runs)`);
  }
  check(alertItems > 0, `table ${TABLE}: ${alertItems} alert items (A#) this night`);

  if (values.restart) {
    console.log('Restarting DynamoDB Local (docker restart pala-ddb), then reading back again:');
    const r = spawnSync('docker', ['restart', 'pala-ddb'], { encoding: 'utf8' });
    check(r.status === 0, 'DynamoDB Local container restarted');
    for (let i = 0; i < 30; i++) {
      if (await fetch(DDB).then(() => true, () => false)) break;
      await new Promise((res) => setTimeout(res, 1000));
    }
    await readBack();
    check((await countItems(`DEV#${DEVICE_ID}`, 'R#', firstReadingTs, lastReadingTs)) === readings, `after the restart: still ${readings} reading items this night`);
  }
  console.log('Smoke test passed.');
}

main().catch((err: unknown) => {
  console.error(err instanceof SmokeError ? err.message : err);
  process.exitCode = 1;
});
