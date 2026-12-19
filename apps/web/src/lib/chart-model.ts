import type { ApiStatus, ForecastResponse, Prediction, StoredReading } from './api';
import { istClock } from './time';

/**
 * Turns API data into what the night chart draws, as a pure function so it can be tested
 * without a browser. Times are epoch milliseconds on a numeric axis; labels are IST.
 */

export interface ChartPoint {
  t: number;
  tempC: number;
}

export interface BandPoint {
  t: number;
  /** [low, high] for a range area. */
  band: [number, number];
}

export interface ChartModel {
  domain: [number, number];
  sensor: ChartPoint[];
  forecast: ChartPoint[];
  /** Dashed line from the newest reading to the predicted minimum. */
  predicted: ChartPoint[];
  /** Uncertainty cone from the newest reading (zero width) to the band at the minimum. */
  band: BandPoint[];
  thresholds: { watchC: number; dangerC: number };
  markers: { sunsetT?: number; sunriseT?: number; nowT?: number; minT?: number };
  yDomain: [number, number];
  yTicks: number[];
  ticks: number[];
  /** Readings left off the line because they were flagged as sensor faults. */
  excludedCount: number;
  summary: string;
}

const HOUR = 3_600_000;
const EDGE = 30 * 60_000;
/** At most this many sensor points are drawn (about one every 3 minutes over a night). */
export const MAX_SENSOR_POINTS = 300;

const isFault = (r: StoredReading) => r.quality.includes('glitch') || r.quality.includes('spike');

/** Keeps every n-th point plus the newest, so the line ends exactly at the latest reading. */
export function downsample<T>(points: readonly T[], max: number): T[] {
  if (points.length <= max) return [...points];
  const step = Math.ceil(points.length / max);
  const kept = points.filter((_, i) => i % step === 0);
  const last = points.at(-1)!;
  return kept.at(-1) === last ? kept : [...kept, last];
}

export function buildChartModel(input: {
  readings: readonly StoredReading[];
  prediction: Prediction | null | undefined;
  forecast: ForecastResponse | undefined;
  thresholds: ApiStatus['thresholds'];
}): ChartModel {
  const { readings, prediction, forecast, thresholds } = input;
  const sunsetT = prediction ? Date.parse(prediction.inputs.sunsetTs) : undefined;
  const sunriseT = prediction ? Date.parse(prediction.inputs.sunriseTs) : undefined;

  const ordered = [...readings].sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  const lastTs = ordered.at(-1) ? Date.parse(ordered.at(-1)!.ts) : undefined;
  const from = sunsetT !== undefined ? sunsetT - EDGE : (lastTs ?? Date.now()) - 12 * HOUR;
  const to = sunriseT !== undefined ? sunriseT + EDGE : (lastTs ?? Date.now()) + HOUR;

  const inWindow = ordered.filter((r) => {
    const t = Date.parse(r.ts);
    return t >= from && t <= to;
  });
  const clean = inWindow.filter((r) => !isFault(r));
  const sensor = downsample(
    clean.map((r) => ({ t: Date.parse(r.ts), tempC: r.tempC })),
    MAX_SENSOR_POINTS,
  );

  const forecastPts = (forecast?.available ? forecast.hours : []).map((h) => ({ t: Date.parse(h.ts), tempC: h.tempC })).filter((p) => p.t >= from && p.t <= to);

  const newest = sensor.at(-1);
  const hasPrediction = prediction && prediction.risk !== 'UNKNOWN' && prediction.predictedMinC !== null && prediction.minAtTs !== null;
  const minT = hasPrediction ? Date.parse(prediction.minAtTs!) : undefined;
  let predicted: ChartPoint[] = [];
  let band: BandPoint[] = [];
  if (hasPrediction && newest && minT !== undefined && minT > newest.t) {
    predicted = [newest, { t: minT, tempC: prediction.predictedMinC! }];
    band = [
      { t: newest.t, band: [newest.tempC, newest.tempC] },
      { t: minT, band: [prediction.bandLowC!, prediction.bandHighC!] },
    ];
  }

  const values = [
    ...sensor.map((p) => p.tempC),
    ...forecastPts.map((p) => p.tempC),
    ...predicted.map((p) => p.tempC),
    ...band.flatMap((b) => b.band),
    thresholds.watchC,
    thresholds.dangerC,
  ];
  const yStep = Math.max(...values) - Math.min(...values) > 12 ? 4 : 2;
  const lo = Math.floor((Math.min(...values) - 1) / yStep) * yStep;
  const hi = Math.ceil((Math.max(...values) + 1) / yStep) * yStep;
  const yTicks: number[] = [];
  for (let v = lo; v <= hi; v += yStep) yTicks.push(v);

  const ticks: number[] = [];
  const firstTick = Math.ceil(from / (2 * HOUR)) * 2 * HOUR;
  for (let t = firstTick; t <= to; t += 2 * HOUR) ticks.push(t);

  const nowT = newest?.t;
  return {
    domain: [from, to],
    sensor,
    forecast: forecastPts,
    predicted,
    band,
    thresholds: { watchC: thresholds.watchC, dangerC: thresholds.dangerC },
    markers: { sunsetT, sunriseT, nowT, minT },
    yDomain: [lo, hi],
    yTicks,
    ticks,
    excludedCount: inWindow.length - clean.length,
    summary: summarise(newest, prediction, thresholds, forecastPts.length > 0),
  };
}

function summarise(newest: ChartPoint | undefined, p: Prediction | null | undefined, th: ApiStatus['thresholds'], hasForecast: boolean): string {
  const parts: string[] = [];
  parts.push(newest ? `Latest reading ${newest.tempC.toFixed(1)} °C at ${istClock(newest.t)}.` : 'No readings yet tonight.');
  if (p && p.risk !== 'UNKNOWN' && p.predictedMinC !== null && p.minAtTs) {
    parts.push(`Predicted minimum ${p.predictedMinC.toFixed(1)} °C (likely ${p.bandLowC!.toFixed(1)} to ${p.bandHighC!.toFixed(1)}) around ${istClock(p.minAtTs)}.`);
  }
  parts.push(`Watch threshold ${th.watchC} °C, danger threshold ${th.dangerC} °C.`);
  parts.push(hasForecast ? 'Forecast shown for comparison.' : 'No forecast for this night.');
  return parts.join(' ');
}
