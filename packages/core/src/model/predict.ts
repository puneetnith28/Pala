import { createHash } from 'node:crypto';
import type { Prediction } from '../types';
import { type B0Params, createB0, createB1 } from './baselines';
import { applyGate, gateReason, radiationGate } from './gate';
import { resolveDewPoint } from './humidity';
import { type M1Params, createM1 } from './m1';
import { type CoolingShape, DEFAULT_M2_CONFIG, createM2 } from './m2';
import { type Bands, type BlendParams, bandFor, blend } from './m3';
import { hoursToMinimum } from './risk-tracker';
import { type CropThreshold, classifyRiskInstant } from './thresholds';
import { type ContextForecastHour, type ContextReading, HOUR_MS, type ModelContext, type ModelEstimate } from './types';

/**
 * The prediction engine's single entry point. Pure and deterministic: no network, no clock, no
 * hidden state. The same inputs always give the same Prediction (and the same inputsHash).
 */

export interface TrainedModels {
  version: string;
  b0: B0Params;
  m1: M1Params;
  m2Shape: CoolingShape;
  blend: BlendParams;
  bands: Bands;
}

export interface PredictInputs {
  fieldId: string;
  nowTs: string;
  sunsetTs: string;
  sunriseTs: string;
  readings: readonly ContextReading[];
  forecast?: readonly ContextForecastHour[];
  thresholds: CropThreshold;
  models: TrainedModels;
}

/** Fallback bands are widened this much because baselines are less certain than the blend. */
const FALLBACK_BAND_FACTOR = 1.5;
/** A probe silent for longer than this makes the prediction degraded. */
export const STALE_PROBE_HOURS = 1;
/** Same rule as ingest spike flagging: a jump above this, against neighbours within the window. */
const SPIKE_JUMP_C = 3;
const SPIKE_WINDOW_MS = 10 * 60_000;
const round2 = (n: number) => Math.round(n * 100) / 100;
const median3 = (a: number, b: number, c: number) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));

/**
 * Replaces isolated spikes in dense probe data with the local median, so one bad reading can
 * neither fake "measured cold" nor drag the estimate. Only neighbours within 10 minutes are
 * compared, so sparse (hourly) data and genuinely fast cooling are left untouched.
 */
export function despike(readings: readonly ContextReading[]): ContextReading[] {
  return readings.map((r, i) => {
    const lo = i === 0 ? 0 : i === readings.length - 1 ? i - 2 : i - 1;
    const win = readings.slice(Math.max(0, lo), Math.max(0, lo) + 3);
    if (win.length < 3) return r;
    const span = Date.parse(win[2]!.ts) - Date.parse(win[0]!.ts);
    if (span > 2 * SPIKE_WINDOW_MS) return r;
    const med = median3(win[0]!.tempC, win[1]!.tempC, win[2]!.tempC);
    return Math.abs(r.tempC - med) > SPIKE_JUMP_C ? { ...r, tempC: med } : r;
  });
}

function unknownPrediction(inp: PredictInputs, readings: readonly ContextReading[], now: number, hours: number, reason: string): Prediction {
  return {
    fieldId: inp.fieldId,
    predictedAtTs: new Date(now).toISOString(),
    inputsHash: inputsHash(inp),
    inputs: { readingCount: readings.length, hoursSinceSunset: round2(hours), forecastAvailable: (inp.forecast ?? []).length > 0, sunsetTs: inp.sunsetTs, sunriseTs: inp.sunriseTs },
    predictedMinC: null,
    bandLowC: null,
    bandHighC: null,
    minAtTs: null,
    modelId: 'none',
    risk: 'UNKNOWN',
    degraded: true,
    reasons: [reason],
    details: {
      estimates: [],
      weightM2: 0,
      gate: 'unknown',
      observedMinC: readings.length ? round2(Math.min(...readings.map((r) => r.tempC))) : null,
      hoursToMin: null,
      thresholdsVerified: inp.thresholds.verified,
    },
  };
}

function nearestTo<T extends { ts: string }>(xs: readonly T[] | undefined, targetMs: number, toleranceMs: number): T | undefined {
  let best: T | undefined;
  let gap = Number.POSITIVE_INFINITY;
  for (const x of xs ?? []) {
    const g = Math.abs(Date.parse(x.ts) - targetMs);
    if (g < gap) [best, gap] = [x, g];
  }
  return gap <= toleranceMs ? best : undefined;
}

/** Hash of everything that can change the answer (rounded so float noise does not matter). */
export function inputsHash(inp: PredictInputs): string {
  const canonical = JSON.stringify({
    f: inp.fieldId,
    n: inp.nowTs,
    s: inp.sunsetTs,
    r: inp.sunriseTs,
    rd: inp.readings.map((x) => [x.ts, round2(x.tempC), x.rhPct === undefined ? null : round2(x.rhPct)]),
    fc: (inp.forecast ?? []).map((h) => [h.ts, round2(h.tempC), h.dewC ?? null, h.cloudPct ?? null, h.windKmh ?? null]),
    t: [inp.thresholds.crop, inp.thresholds.watchC, inp.thresholds.dangerC],
    m: inp.models.version,
  });
  return createHash('sha256').update(canonical).digest('hex').slice(0, 16);
}

export function predict(inp: PredictInputs): Prediction {
  const sunset = Date.parse(inp.sunsetTs);
  const now = Date.parse(inp.nowTs);
  const readings = despike(
    [...inp.readings]
      .filter((r) => Number.isFinite(r.tempC) && Date.parse(r.ts) >= sunset - HOUR_MS / 2 && Date.parse(r.ts) <= now)
      .sort((a, b) => a.ts.localeCompare(b.ts)),
  );
  const ctx: ModelContext = { nowTs: inp.nowTs, sunsetTs: inp.sunsetTs, sunriseTs: inp.sunriseTs, readings, forecast: inp.forecast };
  const hours = (now - sunset) / HOUR_MS;

  if (now >= Date.parse(inp.sunriseTs)) {
    return unknownPrediction(inp, readings, now, hours, 'the night has ended (after sunrise): no minimum left to predict');
  }

  const dewAtSunset = (c: ModelContext) =>
    resolveDewPoint(nearestTo(c.readings, sunset, HOUR_MS / 2), nearestTo(c.forecast, sunset, HOUR_MS)?.dewC)?.dewC;
  const m1 = createM1(inp.models.m1).estimate(ctx);
  const m2 = createM2({ ...DEFAULT_M2_CONFIG, shape: inp.models.m2Shape }, dewAtSunset).estimate(ctx);
  const b1 = createB1().estimate(ctx);
  const b0 = createB0(inp.models.b0).estimate(ctx);
  const m3 = blend(m1, m2, hours, inp.models.blend);

  const primary: ModelEstimate | undefined = [m3, b1, b0].find((e) => e.minC !== null);
  const observedMinC = readings.length ? Math.min(...readings.map((r) => r.tempC)) : null;
  const latest = readings.at(-1)?.tempC;
  const gate = radiationGate(inp.forecast, inp.nowTs, inp.sunriseTs, inp.models.m1.thresholds);
  const forecastAvailable = (inp.forecast ?? []).length > 0;
  const base = {
    fieldId: inp.fieldId,
    predictedAtTs: new Date(now).toISOString(),
    inputsHash: inputsHash(inp),
    inputs: { readingCount: readings.length, hoursSinceSunset: round2(hours), forecastAvailable, sunsetTs: inp.sunsetTs, sunriseTs: inp.sunriseTs },
  };
  const estimates = [m1, m2, m3, b1, b0].map((e) => ({ modelId: e.modelId, minC: e.minC === null ? null : round2(e.minC) }));

  if (!primary || primary.minC === null) {
    return {
      ...base,
      predictedMinC: null,
      bandLowC: null,
      bandHighC: null,
      minAtTs: null,
      modelId: 'none',
      risk: 'UNKNOWN',
      degraded: true,
      reasons: ['not enough data: no probe readings since sunset and no forecast'],
      details: { estimates, weightM2: 0, gate: gate.status, observedMinC, hoursToMin: null, thresholdsVerified: inp.thresholds.verified },
    };
  }

  // The minimum between now and sunrise can never be above what the probe reads right now.
  const point = latest === undefined ? primary.minC : Math.min(primary.minC, latest);
  const isBlend = primary.modelId === 'M3';
  const band = bandFor(inp.models.bands, Math.max(0, hours));
  const widen = isBlend ? 1 : FALLBACK_BAND_FACTOR;
  const bandLowC = round2(Math.min(point, point + band.low * widen));
  const bandHighC = round2(Math.max(point, point + band.high * widen));
  const predictedMinC = round2(point);
  const m1Degraded = m1.diagnostics?.degraded === 1;
  const lastReadingMs = readings.length ? Date.parse(readings.at(-1)!.ts) : undefined;
  const probeSilentH = lastReadingMs === undefined ? null : (now - lastReadingMs) / HOUR_MS;
  const probeStale = probeSilentH !== null && probeSilentH > STALE_PROBE_HOURS;
  const degraded = !isBlend || m1Degraded || !forecastAvailable || probeStale;

  const instant = classifyRiskInstant({ predictedMinC, bandLowC }, inp.thresholds);
  const gated = applyGate(instant, gate, observedMinC ?? undefined, inp.thresholds);
  const width = bandHighC - bandLowC;
  const reasons = [
    gateReason(gate),
    ...primary.reasons,
    `likely range ${bandLowC.toFixed(1)} to ${bandHighC.toFixed(1)} C (${width <= 2.5 ? 'fairly confident' : 'uncertain'})`,
    ...(gated.capped ? ['risk capped at WATCH: cloud or wind forecast, and the probe has not yet measured danger-level cold'] : []),
    ...(probeStale ? [`degraded: no probe reading for ${probeSilentH!.toFixed(1)} h; estimate relies on older data`] : []),
    ...(degraded && !probeStale ? [`degraded: ${!forecastAvailable ? 'no forecast' : !isBlend ? `using ${primary.modelId} fallback` : 'missing forecast cloud or wind'}`] : []),
    ...(inp.thresholds.verified ? [] : ['thresholds are unverified placeholders']),
  ];

  return {
    ...base,
    predictedMinC,
    bandLowC,
    bandHighC,
    minAtTs: primary.minAtTs ?? inp.sunriseTs,
    modelId: primary.modelId,
    risk: gated.risk,
    degraded,
    reasons,
    details: {
      estimates,
      weightM2: round2((m3 as ModelEstimate & { weightM2?: number }).weightM2 ?? 0),
      gate: gate.status,
      observedMinC: observedMinC === null ? null : round2(observedMinC),
      hoursToMin: hoursToMinimum(inp.nowTs, primary.minAtTs ?? inp.sunriseTs),
      thresholdsVerified: inp.thresholds.verified,
    },
  };
}
