# Telegram delivery: setup and checks

Telegram is optional. Without it, every alert is recorded by the dry-run sender and shown on the
dashboard, and nothing leaves the machine. These steps turn on real delivery to one phone.

The bot token and chat id are secrets. Put them only in `.env`, which is gitignored. Never put
them in code, issues, screenshots or logs. Pala never prints the token.

## 1. Create the bot

1. In Telegram, open a chat with **@BotFather** and send `/newbot`. Pick a display name and a
   username ending in `bot`.
2. BotFather replies with a token shaped like `123456789:AA...`. Copy it.
3. Create `.env` from the example if you have not already (`cp .env.example .env`), then set:

   ```bash
   TELEGRAM_BOT_TOKEN=<the token from BotFather>
   ```

4. Open the new bot from your phone and send it any message, for example `/start`. A bot cannot
   message you first, so this step lets it reply to you.
5. Check the setup without printing the token:

   ```bash
   npm run doctor
   ```

   The `TELEGRAM_BOT_TOKEN` line says `set` when the token has the shape BotFather issues. It
   only checks the format: a revoked token still passes here and fails on the first call.

If a token is ever exposed, revoke it in BotFather (`/revoke`) and replace it in `.env`.
