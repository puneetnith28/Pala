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

## Still unproven on the deployed stack

- A reading posted to AWS, and so an alert made by the deployed function. The deployed device keys
  hold only `probe-01`, so the simulated-night flow in DEPLOYMENT.md, which posts as
  `sim-farrukhabad`, needs that device's key added to `/pala/device-api-keys` first.
- A real Telegram send from AWS (dry run by design).
- Alarm notifications (no email set).
