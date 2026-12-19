import {
  type ContextForecastHour,
  type CropThreshold,
  type Logger,
  type NightWindow,
  type Prediction,
  type RiskLevel,
  type TrainedModels,
  INITIAL_RISK_STATE,
  addDays,
  istDate,
  nightWindow,
  predict,
  updateRiskTracker,
} from '@pala/core';
import type { Repo } from '../repo/repo';
import type { RunRequest } from '../scheduler/scheduler';

const HALF_HOUR_MS = 1_800_000;
const MAX_READINGS = 2000;

export interface PredictionRunDeps {
  repo: Repo;
  fieldId: string;
  deviceId: string;
  site: { lat: number; lon: number };
  thresholds: CropThreshold;
  models: TrainedModels;
  /** Forecast for the coming night; may throw or return undefined (the prediction is then degraded). */
  getForecast: () => Promise<readonly ContextForecastHour[] | undefined>;
  log: Logger;
}

export type PredictionRunResult =
  | { status: 'stored'; fieldId: string; nowTs: string; reason: RunRequest['reason']; prediction: Prediction; confirmedRisk: RiskLevel; riskChanged: boolean }
  | { status: 'unchanged'; fieldId: string; nowTs: string; reason: RunRequest['reason']; inputsHash: string };

/** The night a data-time instant belongs to: tonight after sunset, last night before sunrise, else the coming night. */
export function nightFor(nowTs: string, lat: number, lon: number): NightWindow {
  const today = istDate(nowTs);
  const tonight = nightWindow(today, lat, lon);
  if (nowTs >= tonight.sunsetTs) return tonight;
  const lastNight = nightWindow(addDays(today, -1), lat, lon);
  return nowTs <= lastNight.sunriseTs ? lastNight : tonight;
}

/**
 * One prediction run: read tonight's probe data and the forecast, call the pure engine, confirm
 * the risk level over runs (single hysteresis layer), and persist. A run whose inputs are
 * identical to the latest stored prediction stores nothing (idempotent re-runs).
 */
export async function runPrediction(deps: PredictionRunDeps, req: RunRequest): Promise<PredictionRunResult> {
  const night = nightFor(req.nowTs, deps.site.lat, deps.site.lon);
  const from = new Date(Date.parse(night.sunsetTs) - HALF_HOUR_MS).toISOString();
  // Readings flagged as spikes at ingest are excluded; the engine also de-spikes dense data itself.
  const readings = (await deps.repo.queryReadings(deps.deviceId, from, req.nowTs, MAX_READINGS))
    .filter((r) => !r.quality.includes('spike'))
    .map((r) => ({ ts: r.ts, tempC: r.tempC, rhPct: r.rhPct }));

  let forecast: readonly ContextForecastHour[] | undefined;
  try {
    forecast = await deps.getForecast();
  } catch (err) {
    deps.log.warn('forecast unavailable; predicting without it', { err });
  }

  const prediction = predict({
    fieldId: deps.fieldId,
    nowTs: req.nowTs,
    sunsetTs: night.sunsetTs,
    sunriseTs: night.sunriseTs,
    readings,
    forecast,
    thresholds: deps.thresholds,
    models: deps.models,
  });

  const latest = await deps.repo.latestPrediction(deps.fieldId);
  if (latest?.inputsHash === prediction.inputsHash) {
    deps.log.debug('prediction unchanged', { fieldId: deps.fieldId, nowTs: req.nowTs });
    return { status: 'unchanged', fieldId: deps.fieldId, nowTs: req.nowTs, reason: req.reason, inputsHash: prediction.inputsHash };
  }

  const previous = await deps.repo.getRiskState(deps.fieldId);
  const sameNight = previous?.evening === night.eveningIst ? previous : undefined;
  const { state, changed } = updateRiskTracker(sameNight ?? INITIAL_RISK_STATE, { risk: prediction.risk, predictedMinC: prediction.predictedMinC }, deps.thresholds);
  const stored: Prediction = { ...prediction, details: prediction.details ? { ...prediction.details, confirmedRisk: state.confirmed } : undefined };

  await deps.repo.putPrediction(stored);
  await deps.repo.putRiskState(deps.fieldId, { ...state, evening: night.eveningIst, updatedTs: req.nowTs });
  deps.log.info('prediction stored', {
    fieldId: deps.fieldId,
    nowTs: req.nowTs,
    reason: req.reason,
    predictedMinC: stored.predictedMinC,
    risk: stored.risk,
    confirmedRisk: state.confirmed,
    modelId: stored.modelId,
    degraded: stored.degraded,
  });
  return { status: 'stored', fieldId: deps.fieldId, nowTs: req.nowTs, reason: req.reason, prediction: stored, confirmedRisk: state.confirmed, riskChanged: changed };
}
