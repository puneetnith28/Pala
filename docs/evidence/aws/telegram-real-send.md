# Telegram: verified with a real message on 20 December 2026

Recorded on 20 December 2026 between about 09:45 and 09:55 IST, on the author's development
machine. Credentials came from `.env` (gitignored): the bot token and the chat id. Neither appears
below. Only the message ids returned by the Telegram Bot API are recorded. The voice notes were
spoken by Amazon Polly, so the AWS credentials in `~/.aws` were used as well.

## 1. The chat id

`.env` already held `TELEGRAM_CHAT_ID`. It was checked against Telegram's `getUpdates`, using the
same code as `npm run telegram:chat-id`, without printing any id:

```text
private chats that messaged the bot: 1
stored TELEGRAM_CHAT_ID is among them: true
```

## 2. A real test message and voice note

```bash
DELIVERY_MODE=live npm run telegram:test -- --send --voice
```

```text
Sent. Check your phone for the Pala test message.
Voice: Amazon Polly Kajal (neural), 29132 bytes, delivered as voice note (MP3).
Bot API ok: sendMessage message_id=4
Bot API ok: sendVoice message_id=5
```

The Bot API answered `ok` for both calls. Telegram accepted the Polly MP3 as a voice note, so no
OGG conversion or audio-file fallback was needed. Both messages are labelled in Hindi and English
as a test and "not a frost alert".

Without the opt-in, the same command refuses to send:

```text
$ npm run telegram:test -- --send
Real sends are opt-in: set DELIVERY_MODE=live (in the shell or .env) as well as passing --send
```

## 3. Real alerts through the policy, in demo-safe mode

The local API ran with **simulated** data and live delivery:

```bash
DATA_MODE=simulated DELIVERY_MODE=live DEMO_LIVE_SENDS_PER_HOUR=3 … npx tsx --env-file=.env services/api/src/server.ts
```

At startup it logged `"deliveryMode":"live","demoSafe":"3 real sends per hour"`. The seeded
simulated frost night was then played twice with `npm run demo:reset` and `npm run demo:seed`.
These are the stored alerts:

```text
== take 1
  alert       WATCH   delivery=delivered channels={'text': 'sent', 'voice': 'sent'} voice=Kajal
  update      WATCH   delivery=dry-run   channels={'text': 'dry-run', 'voice': 'dry-run'} voice=Kajal
  escalation  DANGER  delivery=delivered channels={'text': 'sent', 'voice': 'sent'} voice=Kajal
  update      DANGER  delivery=dry-run   channels={'text': 'dry-run', 'voice': 'dry-run'} voice=Kajal
  update      DANGER  delivery=dry-run   channels={'text': 'dry-run', 'voice': 'dry-run'} voice=Kajal
  all-clear   GREEN   delivery=delivered channels={'text': 'sent', 'voice': 'sent'} voice=Kajal
== take 2
  (all six messages) delivery=dry-run
```

The server log held 9 `demo-safe: message kept as a dry run` lines, and no warnings or errors.

What this shows:

- **The policy decided the same six messages on both takes.** That is one first alert, an immediate
  escalation, and updates only for worse news at least 45 minutes apart. It ends with one
  all-clear after sunrise.
- **Demo-safe mode sent three of them to the phone in take 1:** the first alert, the escalation and the
  all-clear, each as text plus a Polly voice note. The repeat take sent nothing. The server does
  not log Telegram message ids, so these three sends have stored statuses but no ids.

## 4. An unintended run at about 10:25 IST

This was not part of the planned verification. On 20 December 2026, at about 10:25 IST, the local
API was started to check the demo commands (`demo:budget`, `demo:reset`, `demo:seed`). Live
delivery was still set in `.env` (`DELIVERY_MODE=live`), so real sends went out. It ran on
**simulated** data, in demo-safe mode with 3 real sends per hour.

One simulated frost night was played. It sent three real notifications to the configured chat,
each as text plus a voice note:

```text
  alert       WATCH   delivered
  update      WATCH   dry-run
  escalation  DANGER  delivered
  update      DANGER  dry-run
  update      DANGER  dry-run
  all-clear   GREEN   delivered
```

The demo-safe limit kept the other three notifications as dry runs. The server log held 3
`demo-safe: message kept as a dry run` lines, and no warnings or errors. The token was not in the
log. `demo:budget` then showed `0 of 3 real sends left this hour`.

**No message ids for this run.** By then the alert record kept Telegram's message ids. They were
in the in-memory store of the local API only, and the following `demo:reset` cleared them before
anyone recorded them. The server log does not include them. The Telegram Bot API cannot list
messages a bot has already sent, so the ids cannot be recovered. None are given here.
`DELIVERY_MODE` has since been set back to `dry-run`.

## Summary of real sends on 20 December 2026

| Batch | Time (IST) | What reached the chat | Message ids |
|---|---|---|---|
| Test message (section 2) | about 09:45 to 09:55 | Labelled test text and Polly voice note | text `4`, voice `5` (from the Bot API response) |
| Demo-safe take 1 (section 3) | about 09:45 to 09:55 | Alert, escalation, all-clear (text and voice each) | Not recorded: the server did not store or log ids then |
| Unintended run (section 4) | about 10:25 | Alert, escalation, all-clear (text and voice each) | Lost: held in memory only, cleared by `demo:reset` |

## Limits

- **Simulated data.** The readings were simulated and badged SIMULATED; no field sensor was involved.
- **One chat.** The messages went to the author's own Telegram chat; no farmer received them.
- **Hindi not yet reviewed.** No native speaker has reviewed the Hindi text and voice ([HINDI_REVIEW.md](../../HINDI_REVIEW.md)).
