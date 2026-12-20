# The deployed stack, checked from inside the account (20 December 2026)

Recorded on 20 December 2026 at about 23:30 IST with read-only AWS CLI calls (`describe-*`, `get-*`,
`list-*`, log filters) against the `pala-prod` stack in us-east-1. Nothing was created, invoked or
changed while checking. The account id is left out. This checks each claim the landing page makes
about AWS.

| Service | What the account shows | Landing page claim |
|---|---|---|
| API Gateway | HTTP API, default route throttling burst 20, rate 10 req/s, auto-deploy, one `ANY /{proxy+}` route. `/health` 200; `/status`, `/readings/latest`, `/predictions/latest`, `/demo` 401 without a key | Holds |
| Lambda `pala-prod-api` | Active, nodejs22.x, 512 MB, 30 s. About 2,400 invocations between 08:00 and 18:00 UTC, 1 counted error (below) | Holds |
| Dashboard `pala-prod-web` | Lambda function URL (auth NONE) running the Next.js server behind the Lambda Web Adapter. The read key is a server-side environment variable | Holds |
| Open-Meteo | Two stored predictions for `field-1`, at 09:52 and 09:57 UTC: GREEN, predicted minimum 8.45 °C, model M3 | Holds |
| DynamoDB `pala` | ACTIVE, on-demand, TTL on `ttl`, point-in-time recovery enabled, AWS-owned encryption. 3 items: 2 predictions and the risk state. No readings | Holds |
| S3 audio bucket | AES256, every public access block on, a policy that denies non-TLS access, clips expire after 30 days. 0 objects | Holds |
| CloudWatch | 2 alarms (function errors, error log lines) and 2 metric filters (error lines, scheduled runs). No SNS topic | **Did not hold**: the page said three alarms to SNS and that none had fired. Corrected the same day |
| Polly | The function role allows `polly:SynthesizeSpeech`. Two admin `/test-voice` calls at 09:37 and 09:39 UTC failed with `invalid audio key`, before the stack update at 09:40 UTC. None since, and the bucket is empty | Holds: "not yet on AWS" |
| EventBridge Scheduler | `pala-prod-prediction`, rate(30 minutes), DISABLED | Holds |
| Telegram | Stack parameter `DeliveryMode=dry-run` | Holds |
| Bedrock | Not checked again. The function role has no Bedrock policy because `LlmProvider=template`. Earlier record: [bedrock-access.md](bedrock-access.md) | Holds |
| SSM | 5 SecureStrings under `/pala/`: admin, device and read keys, Telegram token and chat id | Not claimed |

## Why two alarms and no SNS

The template creates the third alarm (scheduled-run heartbeat) only when `DataMode=live`. It
creates the SNS topic only when `AlarmEmail` is set, and that parameter is empty. The alarms
change state but notify nobody.

## The alarms that fired

| Alarm | In ALARM (IST) | Cause in the logs |
|---|---|---|
| Function errors | 14:14 to 14:19 | `TypeError: Cannot read properties of undefined (reading 'http')` at 08:43:48 UTC: an invocation without an HTTP event, most likely a console test right after a deploy. Not reproduced |
| Error log lines | 15:08 to 15:15 | The two failed `/test-voice` calls above (`unhandled handler error`, `invalid audio key`). The committed handler always derives a 32-hex-character key, which the cache accepts. The deployed code was then replaced at 09:40 UTC |

Both alarms are OK. The dashboard function also logged one Lambda Web Adapter panic at 10:10 UTC
(`Connection reset by peer`, os error 104, while forwarding to the Next.js server). Requests just
before and after it succeeded.

## Redeployed the same night

After the check, both functions were updated from the committed tree (`550aeaa`):

- **Dashboard** `pala-prod-web`: code only, at 17:21 UTC, packaged as in
  [DEPLOYMENT.md](../../DEPLOYMENT.md#dashboard-hosting). Environment, layer and URL unchanged.
  Afterwards `/`, `/tonight`, `/why`, `/evidence`, `/demo`, the landing assets, `/api/pala/status`
  and `/api/pala/predictions/latest` all answered 200, and the read key did not appear in the
  page.
- **API stack** `pala-prod`: `sam deploy` with the same parameters (secrets kept their previous
  values), UPDATE_COMPLETE at 17:23 UTC. The change set modified the API function's code and
  replaced nothing. Afterwards `/health` 200, keyed routes 401 without a key, the schedule still
  DISABLED, no error lines in either function's log, both alarms OK.

## Polly on AWS (17:29 UTC)

One admin `POST /test-voice` with the default test text, through API Gateway to the redeployed
function, with the admin key read from SSM and not printed. The response:

```json
{"ok":true,"key":"31c9fc879eac81370b28175756f89b71","bytes":16316,"contentType":"audio/mpeg","audioPath":"/audio/31c9fc879eac81370b28175756f89b71.mp3"}
```

The bucket then held `audio/31c9fc879eac81370b28175756f89b71.mp3` (16,316 bytes). Downloaded, it
is MPEG layer III audio, 24 kHz mono, 48 kbps. This proves Polly synthesis and the S3 clip cache
on the deployed stack. No alert has used them there yet.

## A simulated night on the deployed stack (17:34 to 17:46 UTC)

The deployed device keys held only `probe-01`. A new random key for `sim-farrukhabad` was added to
`/pala/device-api-keys` (SecureString, version 2; `probe-01` unchanged), with the owner's approval.

- **First run:** all 811 readings got 401, because warm containers still held the old key list.
- **Restart:** a description-only update to `pala-prod-api` (no code, setting or mode change)
  started fresh containers.
- **Second run:** `npm run sim -- --scenario calm-clear-frost --speed 240 --start
  2026-12-20T11:51:00Z --device sim-farrukhabad --url <API>/readings`. All 811 readings were
  accepted (`{"202":811}`).

What the deployed function then stored (all SIMULATED):

| Items | Count |
|---|---|
| Readings | 811 |
| Predictions | 30 (the latest: DANGER, predicted minimum −0.86 °C, model M3) |
| Alerts | 5, every one `delivery: dry-run`, voice Kajal, real audio (not the placeholder) |

| Alert time (UTC) | Kind | Severity | Predicted minimum |
|---|---|---|---|
| 15:30 | alert | WATCH | 3.73 °C |
| 17:00 | update | WATCH | 2.51 °C |
| 18:00 | escalation | DANGER | 1.82 °C |
| 19:30 | update | DANGER | 0.53 °C |
| 23:00 | update | DANGER | −0.53 °C |

The S3 bucket then held five more clips, 100 to 134 KB each, one per alert. The dashboard proxy
served the new prediction. No error lines in the function log; both alarms stayed OK. Nothing was
sent to Telegram. These readings expire after 7 days; do not switch `field-1` to `DataMode=live`
while they remain.

## Alarm email (17:39 UTC)

The stack was redeployed with `AlarmEmail` set to the owner's address and no other change. The
change set added the SNS topic `AlarmTopic` and added it as the action of both alarms;
UPDATE_COMPLETE at 17:39 UTC. One email subscription exists on the topic. Whether alarm emails
arrive is not claimed here until the owner confirms the subscription email.

## Live Telegram delivery (17:53 UTC)

With the owner's explicit approval the stack was redeployed with `DeliveryMode=live` (the change set
changed only the function's environment). Checked first:

- **Recipient:** `/pala/telegram-chat-id` is one private chat. The bot token in
  `/pala/telegram-bot-token` answers Telegram `getMe` as `@ThreeAMAlertDemoBot`. Neither value was
  printed.
- **Triggers:** the schedule is off (`DataMode=simulated`), so only posted readings or an admin
  `POST /admin/run-prediction` can make an alert. The dashboard cannot: its demo controls answer 503
  (no `DEMO_ACCESS_KEY`), and its proxy forwards only GET (POST answers 405).
- **Safeguards:** demo-safe mode (first alert, escalation and all-clear only, 3 an hour per
  container), a DynamoDB claim per night, kind, level and 10-minute window so one alert is sent
  once, and the policy's no-repeat rules.

After the deploy the function started with `deliveryMode: live` and all 5 SSM values filled. One
admin run at data time `2026-12-21T02:00:00Z`, just after the simulated night's sunrise, gave a
GREEN prediction and the all-clear for that night. The stored alert:

```text
kind all-clear · severity GREEN · delivery delivered · channels text: sent, voice: sent · attempts 1
voice Kajal (real audio, not the placeholder) · headline "पाले का खतरा टल गया" / "All clear"
```

`delivered` means the Telegram Bot API accepted the text and the voice note. Whether the phone
showed them is not recorded here; it was not yet confirmed by the owner when this was written.

## Still unproven on the deployed stack

- An alert or escalation sent from AWS because readings arrived (the readings path ran with dry-run
  delivery; the live send was admin-triggered).
- A reading from the real probe (`DataMode=live`), and the scheduled runs.
- An alarm notification email arriving (the subscription was confirmed by the owner).
