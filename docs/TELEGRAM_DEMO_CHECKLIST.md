# Telegram demo checklist

For recording a demo where real alerts reach a phone. The data is SIMULATED or REPLAY, never a
real field, and the phone shows that when you press Start. Set up the bot first with
[TELEGRAM.md](TELEGRAM.md).

## 1. Check `.env` (names only; never paste the values anywhere)

| Variable | Needed value |
|---|---|
| `TELEGRAM_BOT_TOKEN` | Set (from @BotFather). Check with `npm run doctor`, which never prints it. |
| `TELEGRAM_CHAT_ID` | Set (from `npm run telegram:chat-id`). |
| `DELIVERY_MODE` | `live`. Without it, everything is a dry run and nothing reaches the phone. |
| `DATA_MODE` | `simulated` (golden frost night) or `replay` (a past night). |
| `DEMO_LIVE_SENDS_PER_HOUR` | Optional, default `3`: the alert, the escalation and the all-clear of one take. |
| `ADMIN_API_KEY`, `DEVICE_API_KEYS` | Set (the demo commands use the admin key). |
| AWS credentials | Optional, in `~/.aws`: with them the voice note is spoken by Amazon Polly; without them it is a labelled placeholder tone. |

## 2. Start things in this order

1. `npm run dev` (the API). The log line `delivery configured` should show `deliveryMode: live`,
   `demoSafe: 3 real sends per hour` and `startReplies: on`.
2. `npm run dev:web` (the dashboard), then open the Tonight page.
3. `npm run demo:budget` should print
   `Telegram: live, demo-safe. 3 of 3 real sends left this hour.`
   If it shows fewer, an earlier take used them; wait until the time it gives, or record as a
   dry run.
4. On the phone, open the bot and press **Start**. It replies in Hindi and English with what Pala
   is, and that the alerts come from simulated or replayed data, not a real sensor.
5. `npm run demo:reset`, then `npm run demo:seed` (add `-- --speed 60` for a slower take).

## 3. What the phone should show

For the golden simulated night:

1. **First alert (WATCH)**: Hindi + English text with the cited sources, then a Hindi voice note.
2. **Escalation (DANGER)**: text, then voice note.
3. **All-clear** after sunrise: text, then voice note.

The updates in between are not sent in demo-safe mode. The dashboard shows them as
"Dry run: not sent", and shows the three real ones as "Sent to Telegram · <time>".

## 4. Another take

`npm run demo:reset` clears the alerts and the notification state, so the next take sends its
first alert again. It does **not** refill the hourly budget: a second take within the hour is
recorded as dry runs and the phone gets nothing. `demo:reset` prints the remaining budget.

## 5. Back to dry run

Remove `DELIVERY_MODE=live` from `.env` (or set `DELIVERY_MODE=dry-run`) and restart
`npm run dev`. `npm run demo:budget` then prints `Telegram: dry run. Nothing is sent to the phone`.

## Notes

- While the API runs with live delivery it reads the bot's messages to answer /start, so
  `npm run telegram:chat-id` will not see new messages. Stop the API first if you need a chat id.
- WhatsApp is a possible future channel. It is **not implemented**; only Telegram is.
