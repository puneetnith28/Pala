/**
 * Downloads ERA5 winters (1 Dec - 1 Mar) for a site, one request per winter, cached on disk.
 * Existing files are never refetched (use --force to refresh).
 *   npm run data:fetch -- --site farrukhabad --from 2015 --to 2024
 * Output: data/raw/<site>/era5-<YYYY>-<YYYY+1>.csv and a manifest with grid cell and gaps.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { createLogger, fetchArchive, findSite, parseSites, toHourlyCsv, winterRange } from '@pala/core';

const POLITE_DELAY_MS = 1_000;
const log = createLogger({ component: 'data-fetch' });

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      site: { type: 'string', default: 'farrukhabad' },
      from: { type: 'string', default: '2015' },
      to: { type: 'string', default: '2024' },
      force: { type: 'boolean', default: false },
    },
  });
  const site = findSite(parseSites(JSON.parse(readFileSync('data/sites.json', 'utf8'))), values.site ?? 'farrukhabad');
  const from = Number(values.from);
  const to = Number(values.to);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from > to || from < 1950) throw new Error('--from/--to must be years with from <= to');

  const dir = `data/raw/${site.id}`;
  mkdirSync(dir, { recursive: true });
  const manifestPath = `${dir}/manifest.json`;
  const manifest: Record<string, unknown> = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};

  for (let year = from; year <= to; year++) {
    const { startDate, endDate, label } = winterRange(year);
    const file = `${dir}/era5-${label}.csv`;
    if (existsSync(file) && !values.force) {
      log.info('cached, skipping', { file });
      continue;
    }
    const archive = await fetchArchive(site, startDate, endDate);
    writeFileSync(file, toHourlyCsv(archive.rows, `ERA5 reanalysis via Open-Meteo (CC BY 4.0), grid ${archive.gridLat},${archive.gridLon}, UTC`));
    manifest[label] = { file, startDate, endDate, hours: archive.rows.length, missingHours: archive.missingHours, gridLat: archive.gridLat, gridLon: archive.gridLon, fetchedAt: new Date().toISOString() };
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    log.info('winter saved', { file, hours: archive.rows.length, missing: archive.missingHours.length });
    await new Promise((r) => setTimeout(r, POLITE_DELAY_MS));
  }
}

main().catch((err: unknown) => {
  log.error('data fetch failed', { err });
  process.exitCode = 1;
});
