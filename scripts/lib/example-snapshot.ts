import { readFileSync } from 'node:fs';
import { findSite, loadForecastFixture, loadTrainedModels, nightWindow, parseHourlyCsv, parseSites, predict, thresholdsFor } from '@pala/core';
import type { AgentSnapshot } from '../../packages/agent/src/tools';

/**
 * A realistic agent snapshot built from a real replayed night (ERA5 reanalysis, badged REPLAY)
 * and its archived forecast, `hoursAfterSunset` hours into the night.
 */
export function exampleSnapshot(evening = '2017-01-11', hoursAfterSunset = 6): AgentSnapshot {
  const site = findSite(parseSites(JSON.parse(readFileSync('data/sites.json', 'utf8'))), 'farrukhabad');
  const night = nightWindow(evening, site.lat, site.lon);
  const nowMs = Date.parse(night.sunsetTs) + hoursAfterSunset * 3_600_000;
  const readings = parseHourlyCsv(readFileSync(`data/replays/${site.id}/${evening}.csv`, 'utf8'))
    .filter((r) => Date.parse(r.ts) <= nowMs)
    .map((r) => ({ ts: r.ts, tempC: r.tempC, rhPct: r.rhPct }));
  const thresholds = thresholdsFor(site.crop);
  const prediction = predict({
    fieldId: site.fieldId,
    nowTs: new Date(nowMs).toISOString(),
    sunsetTs: night.sunsetTs,
    sunriseTs: night.sunriseTs,
    readings,
    forecast: loadForecastFixture(`data/fixtures/forecast-${site.id}-${evening}.json`).hours,
    thresholds,
    models: loadTrainedModels('models'),
  });
  return {
    field: { fieldId: site.fieldId, siteName: site.name, crop: site.crop, advisoryRegion: site.advisoryRegion },
    dataSource: 'REPLAY',
    device: { status: 'ok', lastSeenTs: readings.at(-1)?.ts },
    prediction,
    confirmedRisk: prediction.risk,
    thresholds: { watchC: thresholds.watchC, dangerC: thresholds.dangerC, verified: thresholds.verified },
  };
}
