/**
 * The notification rules for one night, checked on its messages (oldest first). Shared by the
 * end-to-end run and the soak test so both hold every message kind to the same standard.
 */
/** The fields of a stored alert the rules look at. */
export interface NightMessage {
  kind?: string;
  severity: string;
  ts: string;
  predictedMinC?: number | null;
}

/** Most messages one night may produce: alert, escalation, a few colder updates, de-escalation, all-clear. */
export const MAX_MESSAGES_PER_NIGHT = 8;
const COOLDOWN_MIN = 45;

/** Returns the first broken rule, or undefined when the night is well behaved. */
export function brokenNightRule(messages: readonly NightMessage[]): string | undefined {
  const count = (kind: string) => messages.filter((m) => m.kind === kind).length;
  if (messages.length > MAX_MESSAGES_PER_NIGHT) return `${messages.length} messages, at most ${MAX_MESSAGES_PER_NIGHT}`;
  if (count('alert') > 1 || count('escalation') > 1 || count('all-clear') > 1) return 'more than one alert, escalation or all-clear';
  const warned = messages.some((m) => m.severity === 'WATCH' || m.severity === 'DANGER');
  if (warned && count('all-clear') !== 1) return 'a warned night must end with one all-clear';
  for (let i = 1; i < messages.length; i++) {
    const m = messages[i]!;
    const gapMin = (Date.parse(m.ts) - Date.parse(messages[i - 1]!.ts)) / 60_000;
    if ((m.kind === 'update' || m.kind === 'de-escalation') && gapMin < COOLDOWN_MIN) return `${m.kind} only ${gapMin} min after the previous message`;
  }
  const keys = messages.map((m) => `${m.kind}|${m.severity}|${m.predictedMinC}`);
  if (new Set(keys).size !== keys.length) return 'a message was repeated';
  return undefined;
}
