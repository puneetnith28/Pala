/**
 * Fits every trainable model parameter on TRAINING winters only and writes models/*.json with
 * metadata. Deterministic: the same data always gives the same files.
 *   npm run train -- --site farrukhabad
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { TRAIN_WINTERS, createLogger, trainB0, trainM1 } from '@pala/core';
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
