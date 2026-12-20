/**
 * Checks Telegram delivery end to end with one labelled test message.
 *   npm run telegram:test            dry run: prints the message, sends nothing
 *   npm run telegram:test -- --send  sends it to TELEGRAM_CHAT_ID from .env
 * The token and chat id are never printed.
 */
import { parseArgs } from 'node:util';
import { loadConfig } from '@pala/core';
import { createDryRunSender, createTelegramClient, createTelegramSender, sendTestMessage, type Sender } from '../packages/delivery/src/index';

function liveSender(): Sender {
  const config = loadConfig();
  if (!config.telegramBotToken || !config.telegramChatId) {
    throw new Error('--send needs TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in .env (see docs/TELEGRAM.md)');
  }
  return createTelegramSender(createTelegramClient({ token: config.telegramBotToken }), config.telegramChatId);
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { send: { type: 'boolean', default: false } }, strict: true });
  const sender = values.send ? liveSender() : createDryRunSender();
  const result = await sendTestMessage(sender, new Date());
  if (result.mode === 'dry-run') {
    process.stdout.write(`Dry run: nothing was sent. This is the message --send would deliver:\n\n${result.text}\n`);
  } else {
    process.stdout.write('Sent. Check your phone for the Pala test message.\n');
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
