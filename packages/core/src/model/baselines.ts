import { z } from 'zod';
import type { NightRow } from '../data/nights';
import type { SeriesPoint } from './series';
import { assertTrainOnly } from './split';
import { HOUR_MS, type Model, type ModelContext, type ModelEstimate, hoursSinceSunset, unavailable } from './types';

/**
 * B0 persistence: predicted minimum = current temperature minus the average further drop to the
 * night minimum observed at the same hour after sunset (learned on training winters).
 * B1 forecast minimum: the lowest forecast temperature between now and sunrise.
 */

export const B0ParamsSchema = z.object({
  /** dropByHourC[h] = mean of (T at sunset + h hours) - (night minimum), h = 0, 1, 2, ... */
  dropByHourC: z.array(z.number().finite()).min(1),
  nights: z.number().int().positive(),
});
export type B0Params = z.output<typeof B0ParamsSchema>;

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Learns the mean drop per whole hour since sunset. Training winters only (guarded). */
export function trainB0(nights: readonly (NightRow & { series: SeriesPoint[] })[]): B0Params {
  assertTrainOnly(nights, 'trainB0');
  const sums: number[] = [];
  const counts: number[] = [];
  for (const n of nights) {
    const sunset = Date.parse(n.sunsetTs);
    for (const p of n.series) {
      const h = Math.floor((Date.parse(p.ts) - sunset) / HOUR_MS + 1e-9);
      sums[h] = (sums[h] ?? 0) + (p.tempC - n.tMinC);
      counts[h] = (counts[h] ?? 0) + 1;
    }
  }
  const dropByHourC = sums.map((s, h) => round3(s / (counts[h] ?? 1)));
  return { dropByHourC, nights: nights.length };
}

export function createB0(params: B0Params): Model {
  return {
    id: 'B0',
    estimate(ctx: ModelContext): ModelEstimate {
      const latest = ctx.readings.at(-1);
      if (!latest) return unavailable('B0', 'no probe readings since sunset');
      const h = Math.max(0, Math.min(params.dropByHourC.length - 1, Math.floor(hoursSinceSunset(ctx))));
      const drop = Math.max(0, params.dropByHourC[h]!);
      return {
        modelId: 'B0',
        minC: Math.min(latest.tempC, latest.tempC - drop),
        minAtTs: ctx.sunriseTs,
        reasons: [`current ${latest.tempC.toFixed(1)} C minus typical further drop ${drop.toFixed(1)} C at hour ${h} after sunset`],
      };
    },
  };
}

export function createB1(): Model {
  return {
    id: 'B1',
    estimate(ctx: ModelContext): ModelEstimate {
      const now = Date.parse(ctx.nowTs);
      const sunrise = Date.parse(ctx.sunriseTs);
      const rest = (ctx.forecast ?? []).filter((h) => Date.parse(h.ts) >= now - HOUR_MS / 2 && Date.parse(h.ts) <= sunrise);
      if (rest.length === 0) return unavailable('B1', 'no forecast for the rest of the night');
      const min = rest.reduce((best, h) => (h.tempC < best.tempC ? h : best));
      return { modelId: 'B1', minC: min.tempC, minAtTs: min.ts, reasons: [`forecast minimum ${min.tempC.toFixed(1)} C`] };
    },
  };
}
