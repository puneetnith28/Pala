/**
 * Fetches and prints tonight's forecast for a site (live call).
 *   npm run forecast -- --site farrukhabad
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { findSite, formatIst, getForecast, parseSites } from '@pala/core';

const { values } = parseArgs({ options: { site: { type: 'string', default: 'farrukhabad' } } });
const site = findSite(parseSites(JSON.parse(readFileSync('data/sites.json', 'utf8'))), values.site ?? 'farrukhabad');

getForecast(site)
  .then((res) => {
    process.stdout.write(`Forecast for ${site.name} (${res.source}, fetched ${res.fetchedAt}); weather data by Open-Meteo.com\n`);
    for (const h of res.hours.slice(0, 36)) {
      process.stdout.write(`${formatIst(h.ts)} IST  ${h.tempC.toFixed(1)} C  dew ${h.dewC.toFixed(1)} C  cloud ${h.cloudPct}%  wind ${h.windKmh} km/h\n`);
    }
  })
  .catch((err: unknown) => {
    process.stderr.write(`forecast: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  });
