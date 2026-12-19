import { readFileSync } from 'node:fs';
import { type Config, createDiskForecastCache, findSite, loadTrainedModels, parseSites, resolveForecast, thresholdsFor } from '@pala/core';
import type { PredictionSetup } from './runtime';

/**
 * Loads everything the prediction engine needs from the repository files: the configured site,
 * crop thresholds, trained models, and a forecast source (live with a disk cache and stale
 * fallback, or a recorded fixture).
 */
export function loadPredictionSetup(config: Config, opts: { sitesPath?: string; modelsDir?: string; cacheDir?: string } = {}): PredictionSetup {
  const site = findSite(parseSites(JSON.parse(readFileSync(opts.sitesPath ?? 'data/sites.json', 'utf8'))), config.siteId);
  const cache = createDiskForecastCache(opts.cacheDir ?? 'var/cache');
  return {
    site: { lat: site.lat, lon: site.lon },
    thresholds: thresholdsFor(site.crop),
    models: loadTrainedModels(opts.modelsDir ?? 'models'),
    getForecast: async () => (await resolveForecast(site, { source: config.forecastSource, fixturePath: config.forecastFixture, cache })).hours,
  };
}
