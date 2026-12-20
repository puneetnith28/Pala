/**
 * Checks Telegram delivery end to end with one labelled test message.
 *   npm run telegram:test                     dry run: prints the message, sends nothing
 *   npm run telegram:test -- --send           sends it to TELEGRAM_CHAT_ID from .env
 *   npm run telegram:test -- --send --voice   also sends a test voice note and reports whether
 *                                             Telegram took it as MP3, OGG/Opus or a plain audio file
 * The token and chat id are never printed.
 */
import { parseArgs } from 'node:util';
import { loadConfig } from '@pala/core';
import {
  createDryRunSender,
  createPlaceholderSynthesizer,
  createSpeechSynthesizer,
  createTelegramClient,
  createTelegramSender,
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

function liveSender(): Sender {
  const config = loadConfig();
  if (!config.telegramBotToken || !config.telegramChatId) {
    throw new Error('--send needs TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env (see docs/TELEGRAM.md)');
  }
  return createTelegramSender(createTelegramClient({ token: config.telegramBotToken }), config.telegramChatId);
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
}

main().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
