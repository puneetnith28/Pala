import { z } from 'zod';

/**
 * Shared data contracts. The sensor, simulator, replay engine, API, model, agent and dashboard
 * all agree on these shapes. Timestamps are stored as canonical UTC ISO-8601 strings
 * (`YYYY-MM-DDTHH:mm:ss.sssZ`) so they sort lexicographically and form stable keys.
 */

export const PAYLOAD_VERSION = 1 as const;

/** Physically plausible air-temperature bounds accepted at the schema edge (degrees C). */
export const TEMP_MIN_C = -40;
export const TEMP_MAX_C = 60;

export const READING_SOURCES = ['sensor', 'simulator', 'replay'] as const;
export type ReadingSource = (typeof READING_SOURCES)[number];

export const QUALITY_FLAGS = ['glitch', 'spike', 'lateArrival', 'interpolated', 'calibrated'] as const;
export type QualityFlag = (typeof QUALITY_FLAGS)[number];

export const RISK_LEVELS = ['GREEN', 'WATCH', 'DANGER', 'UNKNOWN'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export const DeviceIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{1,63}$/, 'lowercase letters, digits and dashes, 2-64 chars');

/** UTC ISO-8601 timestamp (trailing Z required), normalised to millisecond precision. */
export const UtcTimestampSchema = z.iso
  .datetime({ precision: undefined })
  .transform((s) => new Date(s).toISOString());

export const ReadingSchema = z.object({
  v: z.literal(PAYLOAD_VERSION),
  deviceId: DeviceIdSchema,
  ts: UtcTimestampSchema,
  seq: z.number().int().nonnegative(),
  tempC: z.number().finite().min(TEMP_MIN_C).max(TEMP_MAX_C),
  rhPct: z.number().finite().min(0).max(100).optional(),
  heightCm: z.number().int().min(0).max(1000),
  fwVersion: z.string().min(1).max(32),
  source: z.enum(READING_SOURCES),
  quality: z.array(z.enum(QUALITY_FLAGS)).max(QUALITY_FLAGS.length).default([]),
  note: z.string().max(200).optional(),
});
export type Reading = z.output<typeof ReadingSchema>;
export type ReadingInput = z.input<typeof ReadingSchema>;

export const DeviceSchema = z.object({
  deviceId: DeviceIdSchema,
  fieldId: z.string().min(1),
  heightCm: z.number().int().min(0).max(1000),
  calibrationOffsetC: z.number().finite().min(-5).max(5).default(0),
  fwVersion: z.string().max(32).optional(),
  /** Timestamp of the newest reading seen (data time). */
  lastSeenTs: UtcTimestampSchema.optional(),
  /** Wall-clock time the newest reading was received (used for staleness). */
  lastReceivedAt: UtcTimestampSchema.optional(),
});
export type Device = z.output<typeof DeviceSchema>;

export const FieldSchema = z.object({
  fieldId: z.string().min(1),
  siteId: z.string().min(1),
  crop: z.string().min(1),
  sowingStage: z.string().optional(),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
export type Field = z.output<typeof FieldSchema>;

export const ForecastHourSchema = z.object({
  ts: UtcTimestampSchema,
  tempC: z.number().finite(),
  rhPct: z.number().finite().min(0).max(100),
  dewC: z.number().finite(),
  cloudPct: z.number().finite().min(0).max(100),
  cloudLowPct: z.number().finite().min(0).max(100).optional(),
  windKmh: z.number().finite().min(0),
});
export type ForecastHour = z.output<typeof ForecastHourSchema>;

export const PredictionSchema = z
  .object({
    fieldId: z.string().min(1),
    /** The data-time instant the prediction was made for (the injected `now`). */
    predictedAtTs: UtcTimestampSchema,
    predictedMinC: z.number().finite().nullable(),
    bandLowC: z.number().finite().nullable(),
    bandHighC: z.number().finite().nullable(),
    minAtTs: UtcTimestampSchema.nullable(),
    modelId: z.string().min(1),
    risk: z.enum(RISK_LEVELS),
    reasons: z.array(z.string().min(1)).min(1),
    degraded: z.boolean(),
    inputsHash: z.string().regex(/^[a-f0-9]{16,64}$/),
    inputs: z.object({
      readingCount: z.number().int().nonnegative(),
      hoursSinceSunset: z.number().finite(),
      forecastAvailable: z.boolean(),
      sunsetTs: UtcTimestampSchema,
      sunriseTs: UtcTimestampSchema,
    }),
    /** Explanation data for the "why" view; optional so older stored predictions stay valid. */
    details: z
      .object({
        estimates: z.array(z.object({ modelId: z.string(), minC: z.number().finite().nullable() })),
        weightM2: z.number().min(0).max(1),
        gate: z.string(),
        observedMinC: z.number().finite().nullable(),
        hoursToMin: z.number().nonnegative().nullable(),
        confirmedRisk: z.enum(RISK_LEVELS).optional(),
        thresholdsVerified: z.boolean(),
      })
      .optional(),
  })
  .superRefine((p, ctx) => {
    const nums = [p.predictedMinC, p.bandLowC, p.bandHighC];
    const known = nums.every((n) => n !== null);
    if (p.risk === 'UNKNOWN') return;
    if (!known || p.minAtTs === null) {
      ctx.addIssue({ code: 'custom', message: 'a non-UNKNOWN prediction needs min, band and minAtTs' });
      return;
    }
    const [mid, low, high] = nums as number[];
    if (!(low! <= mid! && mid! <= high!)) {
      ctx.addIssue({ code: 'custom', message: 'band must satisfy bandLowC <= predictedMinC <= bandHighC' });
    }
  });
export type Prediction = z.output<typeof PredictionSchema>;

export const DELIVERY_STATUSES = ['pending', 'delivered', 'partial', 'failed', 'dry-run'] as const;

/**
 * Proof that Telegram accepted a message: the Bot API's message_id and when it
 * was sent. Never holds the chat id or the token; unknown keys are stripped.
 */
export const DeliveryReceiptSchema = z.object({
  messageId: z.number().int().positive(),
  sentAt: UtcTimestampSchema,
});
export type DeliveryReceipt = z.output<typeof DeliveryReceiptSchema>;

export const DeliveryReceiptsSchema = z.object({
  text: DeliveryReceiptSchema.optional(),
  /** `method` says which voice path Telegram accepted (voice-mp3, voice-ogg, audio-mp3). */
  voice: DeliveryReceiptSchema.extend({ method: z.string().optional() }).optional(),
});
export type DeliveryReceipts = z.output<typeof DeliveryReceiptsSchema>;

/**
 * Why a channel was not delivered. `unauthorized` (401, bad token), `blocked` (403, the chat
 * blocked the bot) and `rejected` (other 4xx, e.g. an audio format Telegram refused) are
 * permanent: re-sending the same message to the same chat cannot succeed, so it is not retried.
 */
export const DELIVERY_FAILURE_KINDS = ['rate-limited', 'timeout', 'network', 'server', 'unauthorized', 'blocked', 'rejected', 'speech', 'other'] as const;
export type DeliveryFailureKind = (typeof DELIVERY_FAILURE_KINDS)[number];
export const PERMANENT_FAILURE_KINDS: readonly DeliveryFailureKind[] = ['unauthorized', 'blocked', 'rejected'];
export const DeliveryFailuresSchema = z.object({ text: z.enum(DELIVERY_FAILURE_KINDS).optional(), voice: z.enum(DELIVERY_FAILURE_KINDS).optional() });
export type DeliveryFailures = z.output<typeof DeliveryFailuresSchema>;

export const AlertSchema = z.object({
  fieldId: z.string().min(1),
  ts: UtcTimestampSchema,
  severity: z.enum(RISK_LEVELS),
  headlineHi: z.string().min(1),
  bodyHi: z.string().min(1),
  headlineEn: z.string().min(1),
  bodyEn: z.string().min(1),
  /** Ids into the cited advisory table (the table itself is defined with the agent). */
  advisoryIds: z.array(z.string().min(1)),
  uncertaintyNote: z.string().optional(),
  predictionInputsHash: z.string().min(1),
  audioRef: z.string().optional(),
  delivery: z.enum(DELIVERY_STATUSES).default('pending'),
  /** Notification kind (alert, escalation, update, de-escalation, all-clear). */
  kind: z.string().optional(),
  /** IST date of the night the alert belongs to, and that night's sunrise (for the all-clear). */
  evening: z.string().optional(),
  sunriseTs: UtcTimestampSchema.optional(),
  predictedMinC: z.number().finite().nullable().optional(),
  /** The exact Hindi text that was spoken (shown next to the audio player). */
  transcriptHi: z.string().optional(),
  voice: z.string().optional(),
  /** True when the audio is the generated placeholder, not real Polly speech. */
  placeholderAudio: z.boolean().optional(),
  /** Per-channel delivery outcome, for the dashboard's status chips. */
  channels: z.object({ text: z.string(), voice: z.string() }).optional(),
  /** Telegram message ids for the channels that were really sent (absent on dry runs and older records). */
  receipts: DeliveryReceiptsSchema.optional(),
  /** Why each failed channel failed (absent when nothing failed, and on older records). */
  failures: DeliveryFailuresSchema.optional(),
  attempts: z.number().int().nonnegative().optional(),
  lastError: z.string().optional(),
});
export type Alert = z.output<typeof AlertSchema>;

/**
 * GET /status: what the dashboard needs to label everything it shows. Public by design, so it
 * carries no keys, tokens or chat ids.
 */
export const ApiStatusSchema = z.object({
  dataMode: z.enum(['live', 'simulated', 'replay']),
  badge: z.enum(['LIVE SENSOR', 'SIMULATED', 'REPLAY']),
  fieldId: z.string().min(1),
  deviceId: z.string().min(1),
  site: z.object({ name: z.string().min(1), crop: z.string().min(1), advisoryRegion: z.string().min(1) }).optional(),
  thresholds: z.object({ watchC: z.number().finite(), dangerC: z.number().finite(), verified: z.boolean(), source: z.string() }),
  /** `off` when the server runs without alert delivery. */
  deliveryMode: z.enum(['live', 'dry-run', 'off']),
  llmProvider: z.string().min(1),
  serverTime: UtcTimestampSchema,
});
export type ApiStatus = z.output<typeof ApiStatusSchema>;
