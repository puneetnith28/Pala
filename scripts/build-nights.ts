/**
 * Builds the nights dataset (one row per night) from the downloaded ERA5 winters.
 *   npm run data:nights -- --site farrukhabad
 * Output: data/nights/<site>.csv and data/nights/<site>.summary.json (deterministic).
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
  DEFAULT_RADIATION_THRESHOLDS,
  buildNights,
  createLogger,
  findSite,
  nightsToCsv,
  parseHourlyCsv,
  parseSites,
  summariseNights,
} from '@pala/core';

const log = createLogger({ component: 'build-nights' });
const { values } = parseArgs({ options: { site: { type: 'string', default: 'farrukhabad' } } });
const site = findSite(parseSites(JSON.parse(readFileSync('data/sites.json', 'utf8'))), values.site ?? 'farrukhabad');
const rawDir = `data/raw/${site.id}`;
const files = readdirSync(rawDir).filter((f) => /^era5-\d{4}-\d{4}\.csv$/.test(f)).sort();
if (files.length === 0) throw new Error(`No ERA5 files in ${rawDir}; run npm run data:fetch first`);

const allNights = [];
const allExcluded = [];
for (const file of files) {
  const startYear = Number(file.slice(5, 9));
  const rows = parseHourlyCsv(readFileSync(`${rawDir}/${file}`, 'utf8'));
  const lastEvening = new Date(Date.UTC(startYear + 1, 2, 0)).toISOString().slice(0, 10); // last day of February
  const { nights, excluded } = buildNights({ rows, lat: site.lat, lon: site.lon, firstEvening: `${startYear}-12-01`, lastEvening });
  allNights.push(...nights);
  allExcluded.push(...excluded);
  log.info('winter processed', { file, nights: nights.length, excluded: excluded.length });
}

const summary = {
  site: site.id,
  source: 'ERA5 reanalysis via Open-Meteo (models=era5), hourly, UTC',
  radiationThresholds: DEFAULT_RADIATION_THRESHOLDS,
  ...summariseNights(allNights, allExcluded.length),
  excludedNights: allExcluded,
};
mkdirSync('data/nights', { recursive: true });
writeFileSync(`data/nights/${site.id}.csv`, nightsToCsv(allNights));
writeFileSync(`data/nights/${site.id}.summary.json`, `${JSON.stringify(summary, null, 2)}\n`);
log.info('nights dataset written', { site: site.id, nights: summary.nights, excluded: summary.excluded });
