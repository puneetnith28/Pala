import { z } from 'zod';
import { type ApiStatus, UtcTimestampSchema } from '@pala/core';
import type { Advisory } from '@pala/agent';
import { errorResult, json } from '../http/responses';
import type { Handler } from '../http/types';

/**
 * Read-only routes that exist for the dashboard: service status (provenance labelling), the
 * forecast for a night window (the chart's forecast series) and the cited advisory table (so
 * actions can show their sources). None of them return keys, tokens or chat ids.
 */

/** GET /status */
export function createStatusHandler(getStatus: () => ApiStatus): Handler {
  return async () => json(200, getStatus());
}

/** Longest window /forecast serves: one night plus margins. */
export const MAX_FORECAST_WINDOW_H = 36;

const ForecastQuery = z
  .object({ from: UtcTimestampSchema, to: UtcTimestampSchema })
  .refine((q) => q.from <= q.to, { message: 'from must not be after to', path: ['from'] })
  .refine((q) => Date.parse(q.to) - Date.parse(q.from) <= MAX_FORECAST_WINDOW_H * 3_600_000, {
    message: `window must be at most ${MAX_FORECAST_WINDOW_H} hours`,
    path: ['to'],
  });

export interface ForecastPoint {
  ts: string;
  tempC: number;
}

/**
 * GET /forecast?from&to: forecast hours inside the window. A historic replay night lies outside
 * any current forecast, so it gets `available: false` instead of an unrelated forecast.
 */
export function createForecastHandler(getForecast: () => Promise<readonly ForecastPoint[] | undefined>): Handler {
  return async (event) => {
    const parsed = ForecastQuery.safeParse(event.queryStringParameters ?? {});
    if (!parsed.success) return errorResult(400, z.flattenError(parsed.error));
    const { from, to } = parsed.data;
    let hours: readonly ForecastPoint[] | undefined;
    try {
      hours = await getForecast();
    } catch {
      hours = undefined;
    }
    const inWindow = (hours ?? []).filter((h) => h.ts >= from && h.ts <= to).map((h) => ({ ts: h.ts, tempC: h.tempC }));
    return json(200, { available: inWindow.length > 0, from, to, hours: inWindow });
  };
}

/** GET /advisories: the public parts of the cited advisory table. */
export function createAdvisoriesHandler(table: readonly Advisory[]): Handler {
  const items = table.map((a) => ({
    id: a.id,
    actionEn: a.actionEn,
    actionHi: a.actionHi,
    region: a.region,
    source: a.source,
    verification: { quoteMatched: a.verification.quoteMatched, humanReviewed: a.verification.humanReviewed, checkedOn: a.verification.checkedOn },
    caveats: a.caveats,
  }));
  return async () => json(200, { count: items.length, items }, { 'cache-control': 'public, max-age=300' });
}
