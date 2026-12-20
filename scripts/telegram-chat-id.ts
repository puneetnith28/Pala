/**
 * One-time registration: send any message to your bot from your phone, then run
 *   npm run telegram:chat-id
 * It long-polls Telegram for up to two minutes and prints the private chat ids that messaged the
 * bot. Put yours in .env as TELEGRAM_CHAT_ID (never commit it). The token is never printed.
 */
import { loadConfig } from '@pala/core';
import { createTelegramClient, waitForChatIds } from '../packages/delivery/src/index';

const POLLS = 4;
const POLL_SEC = 30;

async function main(): Promise<void> {
  const config = loadConfig();
  if (!config.telegramBotToken) {
    process.stderr.write('TELEGRAM_BOT_TOKEN is not set in .env (see docs/TELEGRAM.md)\n');
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`Waiting up to ${(POLLS * POLL_SEC) / 60} minutes for a message to the bot. Send it one from your phone now.\n`);
  const ids = await waitForChatIds(createTelegramClient({ token: config.telegramBotToken }), { polls: POLLS, timeoutSec: POLL_SEC });
  if (ids.length === 0) {
    process.stdout.write('No private message reached the bot. Message it from your phone and run this again.\n');
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`Private chats that messaged the bot: ${ids.join(', ')}\n`);
  process.stdout.write('Add yours to .env as TELEGRAM_CHAT_ID=<id>, then run npm run doctor.\n');
}

main().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
