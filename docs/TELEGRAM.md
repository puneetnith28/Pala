# Telegram delivery: setup and checks

Telegram is optional. Without it, every alert is recorded by the dry-run sender and shown on the
dashboard, and nothing leaves the machine. These steps turn on real delivery to one phone.

**Status: verified with a real message on 20 December 2026.** A test text and a Polly voice note
were delivered, and real alerts went out through the notification policy in demo-safe mode. The
evidence, with no token or chat id, is in
[evidence/aws/telegram-real-send.md](evidence/aws/telegram-real-send.md).

**Real sends are opt-in.** Dry run is the default everywhere. Nothing is sent to Telegram unless
`DELIVERY_MODE=live` is set, in the shell or `.env`, together with the bot token and chat id. The
test script also needs `--send`.

The bot token and chat id are secrets. Put them only in `.env`, which is gitignored. Never put
them in code, issues, screenshots or logs. Pala never prints the token.

Telegram is the only delivery channel. WhatsApp is a possible future channel for this audience;
it is **not implemented**.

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

## 2. Capture your chat id

After messaging the bot from your phone, run:

```bash
npm run telegram:chat-id
```

It long-polls Telegram's `getUpdates` for up to two minutes, so you can also run it first and
send the message while it waits. Long polling needs no public URL, unlike a webhook. It prints
every private chat that messaged the bot (groups are ignored). Copy yours into `.env`:

```bash
TELEGRAM_CHAT_ID=<your chat id>
```

`npm run doctor` then shows the chat id as `set`. The API refuses a chat id that is not a number.

A brief network failure or Telegram server error only uses up one poll. If the bot has a webhook
set, Telegram answers `getUpdates` with `409 Conflict` and the script stops: Pala does not use
webhooks, so remove it with the Bot API's `deleteWebhook` method and run the script again.

## 3. Send a test message

```bash
npm run telegram:test                                # dry run: prints the message, sends nothing
DELIVERY_MODE=live npm run telegram:test -- --send   # delivers it to TELEGRAM_CHAT_ID
```

The test message is labelled in Hindi and English as a test and "not a frost alert", with the
time in IST. It goes through the same sender as real alerts. A real send needs both `--send` and
`DELIVERY_MODE=live`; with either one missing nothing leaves the machine. `--send` alone is
refused with a message saying so. The Bot API's message ids are printed, for example
`Bot API ok: sendMessage message_id=4`, never the token or chat id. `--voice` without `--send` uses the placeholder
clip instead of calling Polly. If `--send` fails, the error names the Telegram method
and status, for example `403` when the bot was blocked or never messaged.

## 4. Hear the Hindi voice note

```bash
npm run speech:sample                      # writes pala-speech-sample.mp3 to the system temp folder
npm run speech:sample -- --out alert.mp3   # or to a path you choose
```

It drafts the alert for a real replayed night (2017-01-11, three hours after sunset, a WATCH
moment) with the cited template, and speaks it exactly the way delivery does. With AWS
credentials it makes one Amazon Polly request: neural voice Kajal in `POLLY_REGION` (default
`us-east-1`, because neural Hindi voices are not listed for `ap-south-1`), and standard voice
Aditi if Kajal fails. Without credentials it writes the placeholder tone and prints
`PLACEHOLDER`, so a tone is never mistaken for Polly output.

## 5. Send a test voice note

```bash
DELIVERY_MODE=live npm run telegram:test -- --send --voice
```

After the test text, this sends a short spoken Hindi test sentence with a labelled caption. It is
spoken by Polly when AWS credentials are present, otherwise the placeholder tone is sent. The
script reports how Telegram took it, using the same fallback chain as real alerts:

1. `voice note (MP3)`: Telegram accepted the MP3 as a voice note.
2. `voice note, after converting to OGG/Opus with ffmpeg`: the MP3 was refused (HTTP 400) and
   ffmpeg is installed.
3. `plain audio file`: the voice note was refused and ffmpeg was missing or failed.

Rate limits and server errors (429, 5xx) are not treated as a format problem: they are retried by
the delivery failure handler during real alerts, and reported as an error here.

## 6. Real alerts and demo-safe mode

With `DELIVERY_MODE=live`, the API sends real alerts through the same notification policy as dry
runs:

- each confirmed change is announced once (no repeats);
- updates are only for worse news, at least 45 minutes apart;
- an escalation goes out at once;
- there is one all-clear after sunrise.

**Demo-safe mode** applies on its own when the data is SIMULATED or REPLAY. Each demo reset clears
the alert history, so without it every take would message the phone again.

- Only the first alert, the escalation and the all-clear go to the phone. Updates and
  de-escalations are kept as dry runs.
- At most `DEMO_LIVE_SENDS_PER_HOUR` real sends (default 3, from 0 to 20) in any rolling hour of
  wall-clock time. Resets do not refill this budget, so a second take within the hour sends
  nothing.
- A message that is held back is stored and shown as a dry run, which is what it was. Failed demo
  sends are not retried.
- A live sensor (`DATA_MODE=live`) is never limited: a real farmer's alert always goes out.

```bash
DATA_MODE=simulated DELIVERY_MODE=live DEMO_LIVE_SENDS_PER_HOUR=3 npm run dev   # plus the usual keys
```

### Demo resets, the budget, and /start

`npm run demo:reset` clears the alerts and the notification state (risk tracker and history), so
the next take sends its first alert again. It does not refill the `DEMO_LIVE_SENDS_PER_HOUR`
budget, which counts real sends in the last hour of wall-clock time: a second take within the
hour stays a dry run. `npm run demo:budget` (and `demo:reset`) print how many real sends are left
and, when none are, the time the next one is allowed. `GET /demo` reports the same under
`telegram` (delivery mode and budget only; never the token or chat id).

With live delivery the local API also answers **/start** in Hindi and English: what Pala is, and
that the alerts come from simulated or replayed data unless a real sensor is connected. It replies
only to private chats, ignores a /start older than 10 minutes, stores nothing and logs only
counts. It is the only command. The deployed Lambda does not answer /start (no webhook is set up).

For a recording, follow [TELEGRAM_DEMO_CHECKLIST.md](TELEGRAM_DEMO_CHECKLIST.md).

### Proof of delivery on each alert

When the Bot API accepts a message, the alert record keeps Telegram's `message_id` for the text and
for the voice note, with the time each was sent (`receipts`, see [DATA_MODEL.md](DATA_MODEL.md)).
The chat id and the token are never stored in the alert. The dashboard shows each alert as
"Sent to Telegram · 9:05 PM" (from the stored send time), "Text sent to Telegram · …; voice not
sent" for a partial delivery, "Not sent: delivery failed", or "Dry run: not sent". A dry run or a
held-back demo message stores no message id and is never shown as sent.

### When Telegram fails

Delivery never stops the prediction loop: every failure is caught per channel and stored on the
alert (`failures`, see [DATA_MODEL.md](DATA_MODEL.md)), and the dashboard says why.

| What happens | What Pala does | Stored as |
|---|---|---|
| Rate limit (429) | Waits Telegram's `retry_after` and retries **once**, only if the wait is 10 s or less. A second 429, or a longer wait, fails now; the next prediction run tries again. | `rate-limited` |
| Server or connection error (5xx, refused) | Up to 3 tries with backoff, then the next run tries again (newest message only, up to 6 hours). | `server`, `network` |
| Timeout (15 s) | Not retried at once, because the message may have arrived and a retry would duplicate it. The next run may re-send it. | `timeout` |
| Voice note refused (400) | The text has already gone out. The existing fallbacks are tried: OGG/Opus via ffmpeg if installed, then a plain audio file. If all are refused, the alert is `partial`. | `rejected` (voice) |
| Bad token (401) or the chat blocked the bot (403) | Recorded as failed. The voice note is not tried, and the alert is **never re-sent**: a re-send cannot succeed until the token or chat is fixed. | `unauthorized`, `blocked` |

Error text never contains the token: the client scrubs it from every error, including network
errors that quote the request URL.

## How it is tested

No test contacts Telegram. `packages/delivery/test/telegram-http.test.ts` runs the client
against a fake Bot API over real HTTP (`fake-telegram.ts`) and checks:

- the token is only in the URL path, never in a body or an error message;
- long polling holds a request open past the normal deadline, and a short poll does not;
- the voice fallbacks, MP3 voice note, then OGG/Opus, then a plain audio file;
- a rate limit (429) is left to the retry handler, not mistaken for a format problem;
- the setup test message reaches the configured chat.

`packages/delivery/test/failure-modes.test.ts` runs a whole delivery against the fake API for
each failure: 429 then success, 429 twice, a `retry_after` longer than the bound, the voice note
refused, 403, 401 and a timeout. Each case checks the stored outcome, the exact number of calls,
and that the token is absent from the result. `services/api/test/delivery-failure.test.ts` plays a
whole night with a blocked chat (one call per alert, no re-sends, every prediction run kept) and
with a store that throws (the prediction loop carries on).

`services/api/test/delivery-harness.test.ts` plays a whole frost night through the pipeline
against the fake API. It checks one message per confirmed change with no repeats, text before
voice for every message, and `partial` stored with the text delivered when Telegram refuses
every voice format.
