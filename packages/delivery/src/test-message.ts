import { formatIst } from '@pala/core';
import type { Sender } from './deliver';
import type { VoiceMethod } from './voice';

/**
 * A setup check for Telegram delivery: one plain message that cannot be mistaken for a frost
 * alert. It goes through the same Sender as real alerts, so a dry-run sender records it and a
 * live sender delivers it.
 */

export function testMessageText(at: Date): string {
  const when = `${formatIst(at.toISOString())} IST`;
  return [
    `Pala परीक्षण संदेश (${when})। यह पाले की चेतावनी नहीं है।`,
    `Pala test message (${when}). This is not a frost alert.`,
  ].join('\n\n');
}

export function testVoiceCaption(at: Date): string {
  const when = `${formatIst(at.toISOString())} IST`;
  return `Pala परीक्षण आवाज़ संदेश / Pala test voice note (${when}). This is not a frost alert.`;
}

export interface TestMessageResult {
  mode: Sender['mode'];
  text: string;
}

/** Sends (or, in dry-run, records) the test message. Delivery errors propagate to the caller. */
export async function sendTestMessage(sender: Pick<Sender, 'mode' | 'sendText'>, at: Date): Promise<TestMessageResult> {
  const text = testMessageText(at);
  await sender.sendText(text);
  return { mode: sender.mode, text };
}

/**
 * Sends (or records) a test voice note. A live sender tries a voice note first and falls back as
 * delivery does (OGG/Opus via ffmpeg, then a plain audio file); the method used is returned.
 */
export async function sendTestVoice(sender: Pick<Sender, 'sendVoice'>, mp3: Uint8Array, at: Date): Promise<VoiceMethod | 'dry-run'> {
  return (await sender.sendVoice(mp3, testVoiceCaption(at))).method;
}
