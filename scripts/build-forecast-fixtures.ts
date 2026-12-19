/**
 * Records a real archived forecast (Open-Meteo Historical Forecast API) for every replay night,
 * so replays and demos run with a matching forecast and no network.
 *   npm run data:forecast-fixtures -- --site farrukhabad
 * Output: data/fixtures/forecast-<site>-<evening>.json (raw response wrapped with provenance).
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { FORECAST_VARIABLES, addDays, buildUrl, createLogger, findSite, getJson, parseForecast, parseSites } from '@pala/core';

const HIST_URL = 'https://historical-forecast-api.open-meteo.com/v1/forecast';
const log = createLogger({ component: 'forecast-fixtures' });

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { site: { type: 'string', default: 'farrukhabad' } } });
  const site = findSite(parseSites(JSON.parse(readFileSync('data/sites.json', 'utf8'))), values.site ?? 'farrukhabad');
  const evenings = readdirSync(`data/replays/${site.id}`)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.csv$/.test(f))
    .map((f) => f.slice(0, 10))
    .sort();
  mkdirSync('data/fixtures', { recursive: true });
  for (const evening of evenings) {
    const url = buildUrl(HIST_URL, {
      latitude: site.lat,
      longitude: site.lon,
      start_date: evening,
      end_date: addDays(evening, 1),
      hourly: FORECAST_VARIABLES.join(','),
      timezone: 'GMT',
    });
    const response = await getJson(url);
    const hours = parseForecast(response); // validate before saving
    const file = `data/fixtures/forecast-${site.id}-${evening}.json`;
    const fixture = {
      source: 'Open-Meteo Historical Forecast API (archived forecast, CC BY 4.0)',
      siteId: site.id,
      evening,
      fetchedAt: new Date().toISOString(),
      response,
    };
    writeFileSync(file, `${JSON.stringify(fixture)}\n`);
    log.info('fixture written', { file, hours: hours.length });
  }
}

main().catch((err: unknown) => {
  log.error('fixture build failed', { err });
  process.exitCode = 1;
});
