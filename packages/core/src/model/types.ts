/**
 * Shared model contracts. Every model (baselines B0/B1, regression M1, cooling curve M2, blend
 * M3) reads the same context and returns the same estimate shape, so they can be compared fairly.
 * Models are pure: no network, no clock, no global state.
 */

export interface ContextReading {
  ts: string;
  tempC: number;
  rhPct?: number;
}

export interface ContextForecastHour {
  ts: string;
  tempC: number;
  dewC?: number;
  cloudPct?: number;
  windKmh?: number;
}

export interface ModelContext {
  /** The data-time instant of the prediction (injected, never read from a clock). */
  nowTs: string;
  sunsetTs: string;
  sunriseTs: string;
  /** Probe readings since sunset up to `nowTs`, ascending. */
  readings: readonly ContextReading[];
  /** Hourly forecast covering at least the rest of the night, if available. */
  forecast?: readonly ContextForecastHour[];
}

export interface ModelEstimate {
  modelId: string;
  /** Predicted minimum between now and sunrise, or null when the model cannot answer. */
  minC: number | null;
  minAtTs: string | null;
  reasons: string[];
  /** Numeric diagnostics such as fit RMSE (for blending and the evidence pack). */
  diagnostics?: Record<string, number>;
}

export interface Model {
  readonly id: string;
  estimate(ctx: ModelContext): ModelEstimate;
}

export const HOUR_MS = 3_600_000;

export function hoursSinceSunset(ctx: Pick<ModelContext, 'nowTs' | 'sunsetTs'>): number {
  return (Date.parse(ctx.nowTs) - Date.parse(ctx.sunsetTs)) / HOUR_MS;
}

export const unavailable = (modelId: string, reason: string): ModelEstimate => ({ modelId, minC: null, minAtTs: null, reasons: [reason] });
