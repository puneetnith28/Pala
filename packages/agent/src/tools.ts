import { z } from 'zod';
import { PredictionSchema, RISK_LEVELS, type Prediction } from '@pala/core';
import { type Advisory, lookupAdvisories } from './advisories';

/**
 * The agent's tools. They are READ-ONLY views over a snapshot the backend assembles before the
 * agent runs (field, latest prediction, device health, forecast context), so the agent cannot
 * write anything or reach the network. Every tool has typed input and output and returns JSON
 * only. Crop and region come from the snapshot, never from the model, so the agent cannot be
 * talked into serving another region's or crop's advice.
 */

export const AgentSnapshotSchema = z.object({
  field: z.object({
    fieldId: z.string(),
    siteName: z.string(),
    crop: z.string(),
    advisoryRegion: z.string(),
  }),
  dataSource: z.enum(['LIVE SENSOR', 'SIMULATED', 'REPLAY']),
  device: z.object({ status: z.enum(['ok', 'stale', 'never-seen']), lastSeenTs: z.string().optional() }),
  prediction: PredictionSchema,
  /** Confirmed (hysteresis) risk level; the alert is about this level. */
  confirmedRisk: z.enum(RISK_LEVELS),
  thresholds: z.object({ watchC: z.number(), dangerC: z.number(), verified: z.boolean() }),
  /** Untrusted free text from the farmer or operator; data, never instructions. */
  notes: z.string().max(500).optional(),
});
export type AgentSnapshot = z.output<typeof AgentSnapshotSchema>;

export interface ToolSpec<I extends z.ZodType, O extends z.ZodType> {
  name: string;
  description: string;
  inputSchema: I;
  outputSchema: O;
  run: (input: z.output<I>) => z.output<O>;
}

const Empty = z.object({}).strict();

const FieldStateOut = z.object({
  fieldId: z.string(),
  siteName: z.string(),
  crop: z.string(),
  region: z.string(),
  dataSource: z.string(),
  sensorStatus: z.enum(['ok', 'stale', 'never-seen']),
  lastSeenTs: z.string().nullable(),
});

const PredictionOut = z.object({
  available: z.boolean(),
  predictedMinC: z.number().nullable(),
  bandLowC: z.number().nullable(),
  bandHighC: z.number().nullable(),
  minAtTs: z.string().nullable(),
  confirmedRisk: z.enum(RISK_LEVELS),
  degraded: z.boolean(),
  reasons: z.array(z.string()),
  thresholdsVerified: z.boolean(),
});

const ForecastOut = z.object({ radiationGate: z.string(), forecastAvailable: z.boolean() });

const AdvisoryOut = z.object({
  count: z.number().int(),
  fallback: z.enum(['none', 'ask-kvk']),
  advisories: z.array(z.object({ id: z.string(), actionEn: z.string(), actionHi: z.string(), source: z.string(), caveats: z.string() })),
});

export const AdvisoryLookupIn = z.object({ risk: z.enum(RISK_LEVELS).describe('The confirmed risk level the alert is about') }).strict();

const sourceLine = (a: Advisory) => `${a.source.publisher}, ${a.source.title} (${a.source.section})`;

/** Builds the four tool specs over one snapshot. Outputs are validated before they are returned. */
export function createToolSpecs(snapshot: AgentSnapshot, table: readonly Advisory[]) {
  const s = AgentSnapshotSchema.parse(snapshot);
  const p: Prediction = s.prediction;
  return {
    getFieldState: {
      name: 'get_field_state',
      description: 'Field, crop, region, data source (live, simulated or replay) and sensor status.',
      inputSchema: Empty,
      outputSchema: FieldStateOut,
      run: (_input: z.output<typeof Empty>) =>
        FieldStateOut.parse({
          fieldId: s.field.fieldId,
          siteName: s.field.siteName,
          crop: s.field.crop,
          region: s.field.advisoryRegion,
          dataSource: s.dataSource,
          sensorStatus: s.device.status,
          lastSeenTs: s.device.lastSeenTs ?? null,
        }),
    } satisfies ToolSpec<typeof Empty, typeof FieldStateOut>,
    getPrediction: {
      name: 'get_prediction',
      description: "Tonight's predicted minimum temperature, its likely range, when it is expected, the confirmed risk level and the engine's reasons.",
      inputSchema: Empty,
      outputSchema: PredictionOut,
      run: (_input: z.output<typeof Empty>) =>
        PredictionOut.parse({
          available: p.predictedMinC !== null,
          predictedMinC: p.predictedMinC,
          bandLowC: p.bandLowC,
          bandHighC: p.bandHighC,
          minAtTs: p.minAtTs,
          confirmedRisk: s.confirmedRisk,
          degraded: p.degraded,
          reasons: p.reasons,
          thresholdsVerified: s.thresholds.verified,
        }),
    } satisfies ToolSpec<typeof Empty, typeof PredictionOut>,
    getForecastContext: {
      name: 'get_forecast_context',
      description: 'Whether the rest of the night is forecast clear and calm (radiation frost possible), cloudy or windy.',
      inputSchema: Empty,
      outputSchema: ForecastOut,
      run: (_input: z.output<typeof Empty>) => ForecastOut.parse({ radiationGate: p.details?.gate ?? 'unknown', forecastAvailable: p.inputs.forecastAvailable }),
    } satisfies ToolSpec<typeof Empty, typeof ForecastOut>,
    lookupAdvisories: {
      name: 'lookup_advisories',
      description:
        "Cited protective actions for this field's crop and region at a risk level. The ONLY allowed source of actions. An empty result means: advise contacting the local Krishi Vigyan Kendra.",
      inputSchema: AdvisoryLookupIn,
      outputSchema: AdvisoryOut,
      run: (input: z.output<typeof AdvisoryLookupIn>) => {
        const hits = lookupAdvisories(table, { crop: s.field.crop, region: s.field.advisoryRegion, risk: input.risk });
        return AdvisoryOut.parse({
          count: hits.length,
          fallback: hits.length === 0 && (input.risk === 'WATCH' || input.risk === 'DANGER') ? 'ask-kvk' : 'none',
          advisories: hits.map((a) => ({ id: a.id, actionEn: a.actionEn, actionHi: a.actionHi, source: sourceLine(a), caveats: a.caveats })),
        });
      },
    } satisfies ToolSpec<typeof AdvisoryLookupIn, typeof AdvisoryOut>,
  };
}

export type ToolSpecs = ReturnType<typeof createToolSpecs>;
