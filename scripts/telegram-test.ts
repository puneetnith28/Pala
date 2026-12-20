/**
 * Checks Telegram delivery end to end with one labelled test message.
 *   npm run telegram:test                     dry run: prints the message, sends nothing
 *   DELIVERY_MODE=live npm run telegram:test -- --send
 *                                             sends it to TELEGRAM_CHAT_ID from .env
 *   DELIVERY_MODE=live npm run telegram:test -- --send --voice
 *                                             also sends a test voice note and reports whether
 *                                             Telegram took it as MP3, OGG/Opus or a plain audio file
 * A real send needs both --send and DELIVERY_MODE=live (in the shell or .env): dry run is the
 * default. Only the message ids from the Bot API are printed, never the token or chat id.
 */
import { parseArgs } from 'node:util';
import { loadConfig } from '@pala/core';
import {
  createDryRunSender,
  createPlaceholderSynthesizer,
  createSpeechSynthesizer,
  createTelegramClient,
  createTelegramSender,
  type TelegramClient,
  sendTestMessage,
  sendTestVoice,
  type Sender,
} from '../packages/delivery/src/index';

const TEST_SPEECH_HI = 'यह पाला का परीक्षण संदेश है। यह पाले की चेतावनी नहीं है।';

const METHOD_NOTE: Record<string, string> = {
  'voice-mp3': 'voice note (MP3)',
  'voice-ogg': 'voice note, after converting to OGG/Opus with ffmpeg',
  'audio-mp3': 'plain audio file (Telegram refused the voice note and ffmpeg was unavailable or failed)',
  'dry-run': 'dry run, nothing sent',
};

/** Message ids the Bot API returned, in send order (no other part of the response is kept). */
const sent: { method: string; messageId: number | undefined }[] = [];

function recording(client: TelegramClient): TelegramClient {
  const note = (method: string) => (result: unknown) => {
    sent.push({ method, messageId: (result as { message_id?: number } | undefined)?.message_id });
    return result;
  };
  return {
    ...client,
    sendText: (chatId, text) => client.sendText(chatId, text).then(note('sendMessage')),
    sendVoice: (chatId, audio, mime, caption) => client.sendVoice(chatId, audio, mime, caption).then(note('sendVoice')),
    sendAudio: (chatId, audio, caption) => client.sendAudio(chatId, audio, caption).then(note('sendAudio')),
  };
}

function liveSender(): Sender {
  const config = loadConfig();
  if (config.deliveryMode !== 'live') {
    throw new Error('Real sends are opt-in: set DELIVERY_MODE=live (in the shell or .env) as well as passing --send');
  }
  if (!config.telegramBotToken || !config.telegramChatId) {
    throw new Error('--send needs TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env (see docs/TELEGRAM.md)');
  }
  return createTelegramSender(recording(createTelegramClient({ token: config.telegramBotToken })), config.telegramChatId);
}

async function sendVoice(sender: Sender, at: Date): Promise<void> {
  // A dry run stays offline: no Polly request, the placeholder clip stands in.
  const synth = sender.mode === 'dry-run' ? createPlaceholderSynthesizer() : createSpeechSynthesizer({ region: loadConfig().pollyRegion });
  const clip = await synth.synthesize(TEST_SPEECH_HI);
  const voice = clip.placeholder ? 'PLACEHOLDER tone (not Polly output)' : `Amazon Polly ${clip.voice} (${clip.engine})`;
  const method = await sendTestVoice(sender, clip.audio, at);
  process.stdout.write(`Voice: ${voice}, ${clip.audio.byteLength} bytes, delivered as ${METHOD_NOTE[method] ?? method}.\n`);
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { send: { type: 'boolean', default: false }, voice: { type: 'boolean', default: false } }, strict: true });
  const sender = values.send ? liveSender() : createDryRunSender();
  const at = new Date();
  const result = await sendTestMessage(sender, at);
  if (result.mode === 'dry-run') {
    process.stdout.write(`Dry run: nothing was sent. This is the message --send would deliver:\n\n${result.text}\n`);
  } else {
    process.stdout.write('Sent. Check your phone for the Pala test message.\n');
  }
  if (values.voice) await sendVoice(sender, at);
  for (const s of sent) process.stdout.write(`Bot API ok: ${s.method} message_id=${s.messageId ?? 'missing'}\n`);
}

main().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
