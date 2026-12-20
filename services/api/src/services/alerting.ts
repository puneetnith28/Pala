import {
  type AgentSnapshot,
  type Advisory,
  COPY,
  buildAgentTrace,
  createAlertDrafter,
} from '@pala/agent';
import { type Alert, type CropThreshold, type DataMode, type DeliveryFailures, type Logger, type Prediction, PERMANENT_FAILURE_KINDS, dataModeBadge, deviceHealth, istDate } from '@pala/core';
import { type AudioCache, type ChannelStatus, type DeadLetterLog, type DemoSendGuard, type MessageKind, type RetryOptions, type Sender, type SpeechSynthesizer, createDryRunSender, decideNotification, deliverOnce, overallStatus } from '@pala/delivery';
import type { Repo } from '../repo/repo';
import type { TraceStore } from './agent-trace';

/**
 * After a stored prediction run: decide (policy), draft (agent with template fallback), deliver
 * (text and Hindi voice), and record the alert with per-channel status, transcript, audio key and
 * the agent trace. Delivery never blocks or breaks the prediction run; failures are recorded.
 */

export interface AlertingDeps {
  repo: Repo;
  log: Logger;
  field: { fieldId: string; siteName: string; crop: string; advisoryRegion: string };
  dataMode: DataMode;
  deviceId: string;
  thresholds: CropThreshold;
  table: readonly Advisory[];
  drafter: ReturnType<typeof createAlertDrafter>;
  sender: Sender;
  synth: SpeechSynthesizer;
  cache: AudioCache;
  traceStore?: TraceStore;
  /** Wall clock, for device staleness only. */
  now: () => Date;
  deadLetter?: DeadLetterLog;
  retry?: RetryOptions;
  /** Demo-safe mode for live delivery on simulated or replayed data; ignored for a live sensor. */
  demoSendGuard?: DemoSendGuard;
}

/** The guard only ever applies to demo data; a live sensor's alerts always use the real sender. */
const demoGuardActive = (deps: AlertingDeps) => deps.dataMode !== 'live' && deps.sender.mode === 'live' && deps.demoSendGuard !== undefined;

/** The live sender, unless demo-safe mode keeps this message as a dry run. */
function senderFor(deps: AlertingDeps, kind: MessageKind): Sender {
  if (!demoGuardActive(deps) || deps.demoSendGuard!.take(kind)) return deps.sender;
  deps.log.info('demo-safe: message kept as a dry run', { fieldId: deps.field.fieldId, kind, remainingThisHour: deps.demoSendGuard!.remaining() });
  return createDryRunSender();
}

/**
 * A failed or partial alert is re-sent on later runs, at most this many attempts in total: about
 * six hours of 30-minute runs, matching the recovery window. Only the newest message of a night
 * is ever re-sent, so a dead channel costs at most one re-send per run.
 */
export const MAX_DELIVERY_ATTEMPTS = 12;
/** Only alerts this recent (data time) are recovered; older ones are stale news. */
const RECOVERY_WINDOW_MS = 6 * 3_600_000;

export interface AlertingInput {
  prediction: Prediction;
  confirmedRisk: Prediction['risk'];
  evening: string;
}

export type AlertingResult = { sent: false; reason: string } | { sent: true; kind: MessageKind; alert: Alert };

const sourceLine = (a: Advisory) => `${COPY.sourcePrefix.hi} / ${COPY.sourcePrefix.en} ${a.source.publisher}, ${a.source.title} (${a.source.section})`;

export async function runAlerting(deps: AlertingDeps, input: AlertingInput): Promise<AlertingResult> {
  const p = input.prediction;
  await recoverFailedDeliveries(deps, p.predictedAtTs);
  const history = await deps.repo.listAlerts(deps.field.fieldId, 50);
  const lastAlert = history[0];

  // After sunrise, runs belong to the coming night; the warned night still gets its all-clear.
  const previousNight = lastAlert?.evening && lastAlert.evening !== input.evening ? lastAlert.evening : undefined;
  const previousWarned = previousNight !== undefined && history.some((a) => a.evening === previousNight && (a.severity === 'WATCH' || a.severity === 'DANGER'));
  if (previousNight && previousWarned && lastAlert?.kind !== 'all-clear' && lastAlert?.sunriseTs && p.predictedAtTs >= lastAlert.sunriseTs) {
    return sendAndRecord(deps, { kind: 'all-clear', evening: previousNight, sunriseTs: lastAlert.sunriseTs, prediction: p, snapshotRisk: 'GREEN' });
  }

  const decision = decideNotification({
    evening: input.evening,
    nowTs: p.predictedAtTs,
    sunriseTs: p.inputs.sunriseTs,
    confirmedRisk: input.confirmedRisk,
    predictedMinC: p.predictedMinC,
    coldestAnnouncedC: coldestAnnounced(history, input.evening, input.confirmedRisk),
    warnedTonight: history.some((a) => a.evening === input.evening && (a.severity === 'WATCH' || a.severity === 'DANGER')),
    last: lastAlert?.evening
      ? { evening: lastAlert.evening, kind: (lastAlert.kind ?? 'alert') as MessageKind, severity: lastAlert.severity, predictedMinC: lastAlert.predictedMinC ?? null, sentTs: lastAlert.ts }
      : undefined,
  });
  if (!decision.send) {
    deps.log.debug('no alert', { fieldId: deps.field.fieldId, reason: decision.reason });
    return { sent: false, reason: decision.reason };
  }
  return sendAndRecord(deps, { kind: decision.kind, evening: input.evening, sunriseTs: p.inputs.sunriseTs, prediction: p, snapshotRisk: decision.kind === 'all-clear' ? 'GREEN' : input.confirmedRisk });
}

export const ALERT_CLAIM_BUCKET_MS = 10 * 60 * 1000;

/** Identity of one alert for de-duplication: night, message kind, level and a 10-minute window. */
export function alertClaimKey(evening: string, kind: MessageKind, level: Prediction['risk'], predictedAtTs: string): string {
  const bucket = new Date(Math.floor(Date.parse(predictedAtTs) / ALERT_CLAIM_BUCKET_MS) * ALERT_CLAIM_BUCKET_MS).toISOString();
  return `${evening}|${kind}|${level}|${bucket}`;
}

/** Coldest minimum quoted by tonight's messages at this level (updates are for worse news only). */
function coldestAnnounced(history: readonly Alert[], evening: string, level: Prediction['risk']): number | null {
  const quoted = history
    .filter((a) => a.evening === evening && a.severity === level && a.kind !== 'all-clear')
    .map((a) => a.predictedMinC)
    .filter((c): c is number => typeof c === 'number');
  return quoted.length ? Math.min(...quoted) : null;
}

async function sendAndRecord(
  deps: AlertingDeps,
  m: { kind: MessageKind; evening: string; sunriseTs: string; prediction: Prediction; snapshotRisk: Prediction['risk'] },
): Promise<AlertingResult> {
  const p = m.prediction;

  // Two overlapping runs (say two Lambda containers) can both decide to send the same message.
  // Only the run that wins this conditional write sends; the claim is taken before drafting so
  // the loser spends nothing. Runs a few seconds apart share a bucket; a pair straddling a
  // bucket boundary can still both send (see docs/KNOWN_ISSUES.md).
  const claimKey = alertClaimKey(m.evening, m.kind, m.snapshotRisk, p.predictedAtTs);
  if (!(await deps.repo.claimAlert(deps.field.fieldId, claimKey))) {
    deps.log.info('alert already claimed by another run', { fieldId: deps.field.fieldId, kind: m.kind });
    return { sent: false, reason: 'duplicate: another run already sent this alert' };
  }
  try {
    return await draftDeliverRecord(deps, m);
  } catch (err) {
    // Nothing was recorded: give the claim back so the next run can send this alert. (A send that
    // reached Telegram before the failure may then be repeated; a missed warning is worse.)
    await deps.repo.releaseAlertClaim(deps.field.fieldId, claimKey).catch((releaseErr: unknown) =>
      deps.log.error('alert claim not released; this alert waits for the next 10-minute window', { fieldId: deps.field.fieldId, err: releaseErr }),
    );
    throw err;
  }
}

async function draftDeliverRecord(
  deps: AlertingDeps,
  m: { kind: MessageKind; evening: string; sunriseTs: string; prediction: Prediction; snapshotRisk: Prediction['risk'] },
): Promise<AlertingResult> {
  const p = m.prediction;
  const decision = { kind: m.kind };

  const device = await deps.repo.getDevice(deps.deviceId);
  const health = deviceHealth(device ?? {}, deps.now().toISOString());
  const snapshot: AgentSnapshot = {
    field: deps.field,
    dataSource: dataModeBadge(deps.dataMode),
    device: { status: health.status, lastSeenTs: health.lastSeenTs },
    prediction: p,
    confirmedRisk: m.snapshotRisk,
    thresholds: { watchC: deps.thresholds.watchC, dangerC: deps.thresholds.dangerC, verified: deps.thresholds.verified },
  };

  const outcome = decision.kind === 'all-clear' ? null : await deps.drafter.draft(snapshot);
  const draft = outcome?.draft ?? {
    severity: 'GREEN' as const,
    headlineHi: COPY.allClearHeadline.hi,
    bodyHi: COPY.allClearBody.hi,
    headlineEn: COPY.allClearHeadline.en,
    bodyEn: COPY.allClearBody.en,
    advisoryIds: [] as string[],
    askKvk: false,
    uncertaintyNoteEn: undefined as string | undefined,
  };
  const cited = deps.table.filter((a) => draft.advisoryIds.includes(a.id));
  const result = await deliverOnce({ message: { ...draft, sources: cited.map(sourceLine) }, sender: senderFor(deps, decision.kind), synth: deps.synth, cache: deps.cache, retry: deps.retry, now: deps.now });

  const alert: Alert = {
    fieldId: deps.field.fieldId,
    ts: p.predictedAtTs,
    severity: draft.severity,
    headlineHi: draft.headlineHi,
    bodyHi: draft.bodyHi,
    headlineEn: draft.headlineEn,
    bodyEn: draft.bodyEn,
    advisoryIds: draft.advisoryIds,
    uncertaintyNote: draft.uncertaintyNoteEn,
    predictionInputsHash: p.inputsHash,
    audioRef: result.audioRef,
    delivery: result.status,
    kind: decision.kind,
    evening: m.evening,
    sunriseTs: m.sunriseTs,
    // An all-clear is not a forecast; after sunrise p already belongs to the coming night.
    predictedMinC: m.kind === 'all-clear' ? null : p.predictedMinC,
    transcriptHi: result.transcriptHi,
    voice: result.voice,
    placeholderAudio: result.placeholderAudio,
    channels: result.channels,
    ...(result.receipts ? { receipts: result.receipts } : {}),
    ...(result.failures ? { failures: result.failures } : {}),
    attempts: 1,
    ...(result.errors.length ? { lastError: result.errors.join('; ').slice(0, 500) } : {}),
  };
  await deps.repo.putAlert(alert);
  recordDeadLetters(deps, alert, result.channels, result.errors);
  if (outcome && deps.traceStore) deps.traceStore.put(buildAgentTrace(outcome, snapshot, p.predictedAtTs));
  deps.log.info('alert processed', { fieldId: alert.fieldId, kind: decision.kind, severity: alert.severity, delivery: alert.delivery, source: outcome?.source ?? 'all-clear' });
  return { sent: true, kind: decision.kind, alert };
}

function recordDeadLetters(deps: AlertingDeps, alert: Alert, channels: { text: ChannelStatus; voice: ChannelStatus }, errors: string[]): void {
  for (const channel of ['text', 'voice'] as const) {
    if (channels[channel] !== 'failed') continue;
    deps.deadLetter?.record({
      ts: deps.now().toISOString(),
      fieldId: alert.fieldId,
      alertTs: alert.ts,
      channel,
      error: (errors.find((e) => e.startsWith(channel)) ?? 'unknown error').slice(0, 300),
      attempts: alert.attempts ?? 1,
    });
  }
}

/** The newest message of each night: anything older was replaced and is stale news. */
function newestPerNight(history: readonly Alert[]): Alert[] {
  const seen = new Set<string>();
  return history.filter((a) => {
    const night = a.evening ?? a.ts;
    if (seen.has(night)) return false;
    seen.add(night);
    return true;
  });
}

/**
 * Re-sends the failed channels of a recent failed or partial alert, from the stored alert and
 * cached audio. Only the newest message of its night qualifies: a DANGER warning that a later
 * de-escalation or all-clear replaced is never delivered late.
 */
/**
 * A channel worth re-sending: it failed, and not for a reason a re-send cannot fix (a rejected
 * token, a chat that blocked the bot, or content Telegram refused). Older records without a
 * reason are retried as before.
 */
function shouldResend(a: Alert, channel: 'text' | 'voice'): boolean {
  if ((a.channels?.[channel] ?? 'failed') !== 'failed') return false;
  const kind = a.failures?.[channel];
  return kind === undefined || !PERMANENT_FAILURE_KINDS.includes(kind);
}

export async function recoverFailedDeliveries(deps: AlertingDeps, nowTs: string): Promise<number> {
  // Demo messages are never re-sent: a failed demo send must not turn into repeated messages.
  if (demoGuardActive(deps)) return 0;
  const pending = newestPerNight(await deps.repo.listAlerts(deps.field.fieldId, 20)).filter(
    (a) =>
      (a.delivery === 'failed' || a.delivery === 'partial') &&
      (shouldResend(a, 'text') || shouldResend(a, 'voice')) &&
      (a.attempts ?? 1) < MAX_DELIVERY_ATTEMPTS &&
      Date.parse(nowTs) - Date.parse(a.ts) <= RECOVERY_WINDOW_MS,
  );
  for (const a of pending) {
    const prev = a.channels ?? { text: 'failed', voice: 'failed' };
    const resend = { text: shouldResend(a, 'text'), voice: shouldResend(a, 'voice') };
    const cited = deps.table.filter((x) => a.advisoryIds.includes(x.id));
    const result = await deliverOnce({
      message: { headlineHi: a.headlineHi, bodyHi: a.bodyHi, headlineEn: a.headlineEn, bodyEn: a.bodyEn, sources: cited.map(sourceLine) },
      sender: deps.sender,
      synth: deps.synth,
      cache: deps.cache,
      retry: deps.retry,
      channels: resend,
      now: deps.now,
    });
    const receipts = result.receipts ? { ...a.receipts, ...result.receipts } : a.receipts;
    const channels = {
      text: (resend.text ? result.channels.text : prev.text) as ChannelStatus,
      voice: (resend.voice ? result.channels.voice : prev.voice) as ChannelStatus,
    };
    const textFailure = resend.text ? result.failures?.text : a.failures?.text;
    const voiceFailure = resend.voice ? result.failures?.voice : a.failures?.voice;
    const failures: DeliveryFailures = { ...(textFailure ? { text: textFailure } : {}), ...(voiceFailure ? { voice: voiceFailure } : {}) };
    const { failures: _previousFailures, ...rest } = a;
    const updated: Alert = {
      ...rest,
      channels,
      delivery: overallStatus(channels.text, channels.voice, deps.sender.mode),
      attempts: (a.attempts ?? 1) + 1,
      audioRef: a.audioRef ?? result.audioRef,
      ...(receipts ? { receipts } : {}),
      ...(failures.text || failures.voice ? { failures } : {}),
      ...(result.errors.length ? { lastError: result.errors.join('; ').slice(0, 500) } : {}),
    };
    await deps.repo.putAlert(updated);
    recordDeadLetters(deps, updated, { text: resend.text ? channels.text : 'skipped', voice: resend.voice ? channels.voice : 'skipped' }, result.errors);
    deps.log.info('delivery recovery', { fieldId: a.fieldId, alertTs: a.ts, delivery: updated.delivery, attempts: updated.attempts });
  }
  return pending.length;
}

export const eveningOf = (sunsetTs: string) => istDate(sunsetTs);
