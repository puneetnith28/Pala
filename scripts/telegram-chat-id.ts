/**
 * One-time registration: send /start to your bot from your phone, then run
 *   npm run telegram:chat-id
 * It prints the chat ids that sent /start. Put yours in .env as TELEGRAM_CHAT_ID (never commit it).
 */
import { loadConfig } from '@pala/core';
import { createTelegramClient, startChatIds } from '../packages/delivery/src/index';

const config = loadConfig();
if (!config.telegramBotToken) {
  process.stderr.write('TELEGRAM_BOT_TOKEN is not set in .env\n');
  process.exit(1);
}
createTelegramClient({ token: config.telegramBotToken })
  .getUpdates()
  .then((updates) => {
    const ids = startChatIds(updates);
    process.stdout.write(ids.length ? `Chat ids that sent /start: ${ids.join(', ')}\n` : 'No /start messages yet. Send /start to the bot and run this again.\n');
  })
  .catch((err: unknown) => {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  });
