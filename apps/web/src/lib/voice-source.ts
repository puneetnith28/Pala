import type { Alert } from './api';

/** The Polly voices the delivery package uses (Kajal neural, Aditi standard fallback). */
const POLLY_VOICES = new Set(['Kajal', 'Aditi']);

export type VoiceSource = { kind: 'polly'; voice: string } | { kind: 'placeholder' } | { kind: 'unknown' };

/**
 * Says how an alert's voice note was made, from what the alert itself recorded. The placeholder
 * flag wins; a Polly voice is named only when the alert names one; anything else claims nothing.
 */
export function voiceSource(alert: Pick<Alert, 'audioRef' | 'voice' | 'placeholderAudio'>): VoiceSource | undefined {
  if (!alert.audioRef) return undefined;
  if (alert.placeholderAudio) return { kind: 'placeholder' };
  if (alert.placeholderAudio === false && alert.voice && POLLY_VOICES.has(alert.voice)) return { kind: 'polly', voice: alert.voice };
  return { kind: 'unknown' };
}
