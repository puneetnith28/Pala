/**
 * Runs the backtest on the held-out TEST winters and writes raw per-night, per-cutoff, per-model
 * predictions. Everything quoted publicly is derived from these files by `npm run evidence`.
 *   npm run backtest -- --site farrukhabad
 * Output: docs/evidence/raw/backtest-test.csv and docs/evidence/raw/backtest-meta.json
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
  type BacktestProduct,
  DEFAULT_CUTOFF_HOURS,
  TEST_WINTERS,
  createLogger,
  findSite,
  loadTrainedModels,
  parseForecastArchiveCsv,
  parseSites,
  recordsToCsv,
  runBacktest,
  thresholdsFor,
} from '@pala/core';
import { gitRevision } from './lib/git';
import { loadNightsWithSeries } from './lib/training-data';

const log = createLogger({ component: 'backtest' });
const { values } = parseArgs({ options: { site: { type: 'string', default: 'farrukhabad' } } });
const site = findSite(parseSites(JSON.parse(readFileSync('data/sites.json', 'utf8'))), values.site ?? 'farrukhabad');

function loadForecasts(product: BacktestProduct) {
  const dir = `data/forecasts/${site.id}`;
  const rows = readdirSync(dir)
    .filter((f) => f.startsWith(`${product}-`) && f.endsWith('.csv'))
    .sort()
    .flatMap((f) => parseForecastArchiveCsv(readFileSync(`${dir}/${f}`, 'utf8')));
  return new Map(rows.map((r) => [Date.parse(r.ts), r]));
}

const started = Date.now();
const models = loadTrainedModels('models');
const result = runBacktest({
  nights: loadNightsWithSeries(site.id),
  forecasts: { 'prev-day1': loadForecasts('prev-day1'), hist: loadForecasts('hist') },
  models,
  thresholds: thresholdsFor(site.crop),
  cutoffs: DEFAULT_CUTOFF_HOURS,
  split: 'test',
});

mkdirSync('docs/evidence/raw', { recursive: true });
writeFileSync('docs/evidence/raw/backtest-test.csv', recordsToCsv(result.records));
const meta = {
  site: site.id,
  split: 'test',
  winters: TEST_WINTERS,
  nights: result.nights,
  cutoffHours: DEFAULT_CUTOFF_HOURS,
  notCovered: { 'prev-day1': result.notCovered['prev-day1'].length, hist: result.notCovered.hist.length },
  records: result.records.length,
  modelsVersion: models.version,
  gitRevision: gitRevision(),
  generatedAt: new Date().toISOString(),
  truth: 'ERA5 reanalysis night minimum (Open-Meteo, models=era5), not field sensors',
  probeStandIn: 'ERA5 hourly 2 m temperature and humidity up to the cutoff only',
  forecastProducts: {
    'prev-day1': 'Open-Meteo Previous Runs API, issued about one day earlier (headline: no information after the cutoff)',
    hist: 'Open-Meteo Historical Forecast API, stitched first hours of later runs (optimistic bracket)',
  },
};
writeFileSync('docs/evidence/raw/backtest-meta.json', `${JSON.stringify(meta, null, 2)}\n`);
log.info('backtest written', { nights: result.nights, records: result.records.length, notCovered: meta.notCovered, ms: Date.now() - started });
