/**
 * Fits every trainable model parameter on TRAINING winters only and writes models/*.json with
 * metadata. Deterministic: the same data always gives the same files.
 *   npm run train -- --site farrukhabad
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { DEFAULT_CUTOFF_HOURS, TRAIN_WINTERS, createLogger, trainB0, trainBlend, trainM1 } from '@pala/core';
import { loadNightsWithSeries, trainNights } from './lib/training-data';

const log = createLogger({ component: 'train' });
const { values } = parseArgs({ options: { site: { type: 'string', default: 'farrukhabad' } } });
const site = values.site ?? 'farrukhabad';

const train = trainNights(loadNightsWithSeries(site));
const meta = { site, trainWinters: TRAIN_WINTERS, trainNights: train.length, source: 'ERA5 reanalysis via Open-Meteo' };

mkdirSync('models', { recursive: true });
const b0 = trainB0(train);
writeFileSync('models/b0.json', `${JSON.stringify({ meta, params: b0 }, null, 2)}\n`);
log.info('B0 trained', { nights: b0.nights, dropByHourC: b0.dropByHourC });

const m1 = trainM1(train);
writeFileSync('models/m1.json', `${JSON.stringify({ meta: { ...meta, features: ['tSunsetC', 'dewSunsetC', 'cloudNightPct', 'windNightKmh'] }, params: m1 }, null, 2)}\n`);
log.info('M1 trained', { variant: m1.variant, cv: m1.cv, trainMaeC: m1.trainMaeC, coefficients: m1.all });

const m3 = trainBlend(train, m1, DEFAULT_CUTOFF_HOURS);
writeFileSync(
  'models/m3.json',
  `${JSON.stringify({ meta: { ...meta, cutoffHours: DEFAULT_CUTOFF_HOURS, note: 'Errors are in-sample on training winters; held-out results come from the backtest.' }, params: m3 }, null, 2)}\n`,
);
log.info('M3 trained', { shape: m3.shape, blend: m3.params, trainMaeC: m3.trainMaeC, cases: m3.cases });
for (const h of m3.maeByHour) {
  const band = m3.bands.byHour.find((b) => b.hour === h.hour);
  log.info('training error by hour', { hour: h.hour, maeM1: h.m1, maeM2: h.m2, maeM3: h.m3, bandWidthC: band ? Math.round((band.high - band.low) * 100) / 100 : null, n: h.n });
}
