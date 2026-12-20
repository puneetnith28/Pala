# Known issues and limitations

Written at the `v1-freeze` tag (20 December 2026). From the freeze on, only bugs that break the
demo are fixed. Each item says what is true now, so nobody presents more than exists.

## Not done yet

| Issue | Effect | Where it is tracked |
|---|---|---|
| **Deployed on 20 December 2026, in simulated mode; most of it unexercised on AWS.** The author deployed the stack by hand, with help from an AI coding agent (Antigravity), after the build machine's identity was refused ([evidence](docs/evidence/aws/deployment-blocked.md)). From outside: `/health` answers, reads without the key are refused, and the dashboard (a Lambda function URL) shows simulated data, Telegram in dry run and template drafting ([evidence](docs/evidence/aws/deployment-live.md)). Not recorded: the deploying identity, the parameters, and whether the permissions boundary was used. No reading has been posted, so the live dashboard waits for one; table writes, alerts, Polly into S3, SSM reads beyond the read key, and the alarms are unverified there. | Say "live on AWS in simulated mode", never "in the field" | [DEPLOYMENT.md](docs/DEPLOYMENT.md) |
| **The demo controls are not expected to work on the deployed stack.** `/demo` and `npm run demo:seed` play a night in the background after answering, and a Lambda freezes between requests. Posting readings with the simulator works instead ([DEPLOYMENT.md](docs/DEPLOYMENT.md#fill-the-live-dashboard-with-a-simulated-night)), shown under `sam local`, not yet live. | The live dashboard needs readings posted to leave its waiting state | [DEPLOYMENT.md](docs/DEPLOYMENT.md) |
| **The Why and Evidence pages are in English only**, and the Hindi page shows clock times as "3:27 PM". The Tonight page, which a farmer uses, is in Hindi. | A Hindi-only reader cannot follow the technical pages | [UX.md](docs/UX.md) |
| **The live dashboard sends no `strict-transport-security` or `content-security-policy` header** (it does send `x-frame-options: DENY`, `nosniff` and a referrer policy). | Weaker browser-side defence in depth; the function URL is HTTPS only | [deployment-live.md](docs/evidence/aws/deployment-live.md) |
| **No hardware in hand.** The firmware compiles but has never run in a field, and the calibration log is empty. | No LIVE SENSOR footage, and no "works with a real probe" claim | [HARDWARE.md](docs/HARDWARE.md), [CALIBRATION.md](docs/CALIBRATION.md) |
| **No live run of an LLM.** There is no Gemini key. Bedrock was tried on 20 December: after an IAM policy was added, model discovery works (Claude Sonnet 4.6 inference profiles listed as active in us-east-1), but every inference call is refused with `ValidationException: Operation not allowed`, so no model has run ([evidence](docs/evidence/aws/bedrock-access.md)). Drafting is tested with a scripted model only, and no real-provider evals have run. Polly has run for real since 20 December ([evidence](docs/evidence/aws/polly-speech-sample.md)), and Telegram was verified with a real message on 20 December ([evidence](docs/evidence/aws/telegram-real-send.md)). | Drafting uses the cited template. Delivery is a dry run unless `DELIVERY_MODE=live`; without AWS credentials the voice note is a labelled placeholder tone | [FAILURES.md](docs/FAILURES.md), [SECURITY.md](docs/SECURITY.md) |
| **Duplicate-alert guard has a window edge.** Overlapping runs claim an alert by night, kind, level and a 10-minute window of the run time; two runs a few seconds apart that straddle a window boundary (for example 14:59:59 and 15:00:01) could both send. | A rare duplicate message, never a missed one | `services/api/src/services/alerting.ts` (`alertClaimKey`) |
| **A Lambda killed mid-send keeps its alert claim.** A failure that throws gives the claim back, but a timeout cannot. The alert then waits for the next run in a new 10-minute window (up to 30 minutes on the schedule). A send that reached Telegram before such a failure can be repeated by the next run. | A late warning, or a repeated one; not a lost one | [DEPLOYMENT.md](docs/DEPLOYMENT.md) |
| **The deployed dashboard is public.** The API's reads need a key, but the dashboard server adds it for every visitor. | Anyone with the dashboard URL sees the field's status and alerts | [DEPLOYMENT.md](docs/DEPLOYMENT.md) |

## Honesty limits of the evidence

- **No frost in the held-out data.** No held-out ERA5 night at the site reached 2 °C or 0 °C, so no
  frost detection rate can be claimed. DANGER appears only on the simulated frost night.
- **ERA5 stands in for the probe.** All accuracy figures are against reanalysis for one grid cell,
  not field sensors ([CLAIMS.md](docs/CLAIMS.md)).
- **The blend is not best all night.** After about 10 hours, plain persistence and the bare cooling curve are more accurate. The uncertainty band is under-covered in the first hours ([evidence/backtest.md](docs/evidence/backtest.md), [evidence/calibration.md](docs/evidence/calibration.md)).
- **Thresholds are unverified placeholders.** WATCH is 4 °C and DANGER 2 °C, for air at the probe. The dashboard says so while `verified: false` ([THRESHOLDS.md](docs/THRESHOLDS.md)).
- **The Hindi copy has not had a native-speaker review.** Every dashboard and alert string is listed as pending in [HINDI_REVIEW.md](docs/HINDI_REVIEW.md). The author has listened to a Polly clip (female voice, clear, understandable; 20 December 2026), which checks the audio, not the wording.
- **No farmer testing.** The persona is a composite.

## Behaviour to be aware of

- **A probe that dies early sends no message to the farmer.** Prediction runs follow the data, so a silent probe stops them. The dashboard shows a stale banner and the device turns stale, but no "probe silent" alert is sent ([SOAK.md](docs/SOAK.md)). For the same reason, failed deliveries are not retried while the probe is silent.
- **Confirmation lag.** A level needs two runs in a row, so on the simulated frost night the WATCH update at 23:30 already quotes a minimum below 2 °C, while DANGER is confirmed at 00:00. This is by design, to avoid flapping ([THRESHOLDS.md](docs/THRESHOLDS.md)).
- **After sunrise, the page moves on to the coming evening.** To keep a warning on screen for capture, use `npm run demo:seed -- --until danger` ([DEMO.md](docs/DEMO.md)).
- **The in-memory store forgets everything on restart.** This is the default for the local demo. Demo reset is refused unless the store is in memory, so it can never wipe a table.
- **One field, one site.** The configuration and dashboard serve a single field (`FIELD_ID`) at one site.

## Security items left open (low severity)

From the pre-release review ([SECURITY.md](docs/SECURITY.md)):

- **The LLM output validator checks severity, citations and every number, but not advice phrased without numbers.** The model's only inputs are sensor numbers and the static advisory table, and the template is the default.
- **No Content-Security-Policy on the dashboard**, because Next.js needs nonces for inline scripts. Other headers are set.
- **The API has no lockout of its own.** It relies on API Gateway throttling (`template.yaml`) and on key length, which config enforces for a live sensor.

## Development notes

- `next dev` writes `apps/web/AGENTS.md` on every run. It is gitignored.
- The dashboard's Lighthouse mobile run scored 100 for accessibility and for best practices. Layout shift was not re-measured after the loading skeletons were added.
