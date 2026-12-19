import { z } from 'zod';
import { AlertSchema, ApiStatusSchema, PredictionSchema, ReadingSchema } from '@pala/core/schemas';

/**
 * Typed client for the Pala API, called through the dashboard's read-only proxy (/api/pala).
 * Every response is validated with the shared zod contracts, so a schema drift shows up as a
 * clear error state instead of a silently wrong number.
 */

export const API_PREFIX = '/api/pala';
const TIMEOUT_MS = 10_000;

export const StoredReadingSchema = ReadingSchema.extend({ receivedAt: z.string() });
export type StoredReading = z.output<typeof StoredReadingSchema>;
export type Prediction = z.output<typeof PredictionSchema>;
export type Alert = z.output<typeof AlertSchema>;
export type ApiStatus = z.output<typeof ApiStatusSchema>;

const ReadingsResponseSchema = z.object({ deviceId: z.string(), count: z.number(), items: z.array(StoredReadingSchema) });
const AlertsResponseSchema = z.object({ fieldId: z.string(), count: z.number(), items: z.array(AlertSchema) });

export const ForecastResponseSchema = z.object({
  available: z.boolean(),
  from: z.string(),
  to: z.string(),
  hours: z.array(z.object({ ts: z.string(), tempC: z.number() })),
});
export type ForecastResponse = z.output<typeof ForecastResponseSchema>;

export const AdvisoryViewSchema = z.object({
  id: z.string(),
  actionEn: z.string(),
  actionHi: z.string(),
  region: z.string(),
  source: z.object({ title: z.string(), publisher: z.string(), date: z.string(), section: z.string(), url: z.string(), archivedUrl: z.string().optional() }),
  verification: z.object({ quoteMatched: z.boolean(), humanReviewed: z.boolean(), checkedOn: z.string() }),
  caveats: z.string(),
});
export type AdvisoryView = z.output<typeof AdvisoryViewSchema>;
const AdvisoriesResponseSchema = z.object({ count: z.number(), items: z.array(AdvisoryViewSchema) });

export const AgentTraceSchema = z.object({
  ts: z.string(),
  fieldId: z.string(),
  source: z.enum(['llm', 'template']),
  cached: z.boolean(),
  attempts: z.number(),
  fallbackReasons: z.array(z.string()),
  confirmedRisk: z.string(),
  advisoryIds: z.array(z.string()),
  tools: z.array(z.object({ tool: z.string(), input: z.string(), output: z.string() })),
  notes: z.string().optional(),
});
export type AgentTrace = z.output<typeof AgentTraceSchema>;

export const DeviceHealthSchema = z.object({
  deviceId: z.string(),
  fieldId: z.string().optional(),
  status: z.enum(['ok', 'stale', 'never-seen']),
  lastSeenTs: z.string().optional(),
  lastReceivedAt: z.string().optional(),
  secondsSinceReceived: z.number().optional(),
  fwVersion: z.string().optional(),
  batteryV: z.number().optional(),
});
export type DeviceHealth = z.output<typeof DeviceHealthSchema>;

export const DemoStateSchema = z.object({
  status: z.enum(['idle', 'running', 'finished', 'stopped', 'failed']),
  source: z.string().optional(),
  speed: z.union([z.literal(60), z.literal(600), z.literal('max')]).optional(),
  sent: z.number(),
  total: z.number(),
  startedAt: z.string().optional(),
  dataFromTs: z.string().optional(),
  dataToTs: z.string().optional(),
  error: z.string().optional(),
});
export type DemoState = z.output<typeof DemoStateSchema>;

export const DemoInfoSchema = z.object({
  enabled: z.boolean(),
  disabledReason: z.string().optional(),
  speeds: z.array(z.union([z.number(), z.literal('max')])),
  sources: z.array(z.object({ id: z.string(), kind: z.enum(['scenario', 'replay']), label: z.string() })),
  state: DemoStateSchema,
});
export type DemoInfo = z.output<typeof DemoInfoSchema>;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
  /** The API answered but has nothing yet (no prediction, no trace). */
  get isEmpty(): boolean {
    return this.status === 404;
  }
  /** The API could not be reached (proxy 502, timeout, network). */
  get isUnreachable(): boolean {
    return this.status === 0 || this.status === 502 || this.status === 503 || this.status === 504;
  }
}

async function getJson<T>(path: string, schema: z.ZodType<T>, fetchImpl: typeof fetch = fetch): Promise<T> {
  let res: Response;
  try {
    res = await fetchImpl(`${API_PREFIX}${path}`, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new ApiError(0, 'network error');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: unknown };
    throw new ApiError(res.status, typeof body.error === 'string' ? body.error : `HTTP ${res.status}`);
  }
  const parsed = schema.safeParse(await res.json());
  if (!parsed.success) throw new ApiError(422, `unexpected response from ${path}`);
  return parsed.data;
}

/** Returns null for 404 ("nothing yet"), so the UI can show an empty state, not an error. */
async function getOptional<T>(path: string, schema: z.ZodType<T>, fetchImpl?: typeof fetch): Promise<T | null> {
  try {
    return await getJson(path, schema, fetchImpl);
  } catch (err) {
    if (err instanceof ApiError && err.isEmpty) return null;
    throw err;
  }
}

const q = (params: Record<string, string | number | undefined>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) s.set(k, String(v));
  return s.toString() ? `?${s}` : '';
};

export const api = {
  status: (f?: typeof fetch) => getJson('/status', ApiStatusSchema, f),
  latestReadings: (deviceId: string, limit = 1000, f?: typeof fetch) => getJson(`/readings/latest${q({ deviceId, limit })}`, ReadingsResponseSchema, f).then((r) => r.items),
  latestPrediction: (f?: typeof fetch) => getOptional('/predictions/latest', PredictionSchema, f),
  alerts: (limit = 20, f?: typeof fetch) => getJson(`/alerts${q({ limit })}`, AlertsResponseSchema, f).then((r) => r.items),
  forecast: (from: string, to: string, f?: typeof fetch) => getJson(`/forecast${q({ from, to })}`, ForecastResponseSchema, f),
  advisories: (f?: typeof fetch) => getJson('/advisories', AdvisoriesResponseSchema, f).then((r) => r.items),
  latestTrace: (f?: typeof fetch) => getOptional('/agent/trace/latest', AgentTraceSchema, f),
  demo: (f?: typeof fetch) => getJson('/demo', DemoInfoSchema, f),
  deviceHealth: (deviceId: string, f?: typeof fetch) => getJson(`/devices/${encodeURIComponent(deviceId)}/health`, DeviceHealthSchema, f),
};

export const audioUrl = (key: string) => `${API_PREFIX}/audio/${encodeURIComponent(key)}`;

export type DemoSpeed = 60 | 600 | 'max';

/** Calls the dashboard's guarded demo route (not the API directly). */
export async function demoAction(action: 'start' | 'stop' | 'reset', accessKey: string, body?: { source: string; speed: DemoSpeed }): Promise<DemoState> {
  let res: Response;
  try {
    res = await fetch(`/api/demo/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-demo-key': accessKey },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ApiError(0, 'network error');
  }
  const payload = (await res.json().catch(() => ({}))) as { error?: unknown; state?: unknown };
  if (!res.ok) throw new ApiError(res.status, typeof payload.error === 'string' ? payload.error : `HTTP ${res.status}`);
  const state = DemoStateSchema.safeParse(payload.state);
  if (!state.success) throw new ApiError(422, 'unexpected demo response');
  return state.data;
}
