# Known issues and limitations

Written at the `v1-freeze` tag (20 December 2026). From the freeze on, only bugs that break the
demo are fixed. Each item says what is true now, so nobody presents more than exists.

## Not done yet

| Issue | Effect | Where it is tracked |
|---|---|---|
| **Nothing is deployed to AWS.** `template.yaml` (API Gateway, one Lambda running the whole product, DynamoDB, an EventBridge Scheduler schedule, least-privilege IAM, secrets from SSM) passes `sam validate --lint` and `sam build`, and was run on 20 December under `sam local` against DynamoDB Local ([evidence](docs/evidence/aws/sam-full-product.md)), but no stack exists. `sam deploy` has never been run, so real IAM, the schedule firing and SSM reads are untested on AWS. There is no Amplify hosting yet. | Every run is local; say "planned", not "live on AWS" | [ARCHITECTURE.md](docs/ARCHITECTURE.md#aws-mapping) |
| **No hardware in hand.** The firmware compiles but has never run in a field, and the calibration log is empty. | No LIVE SENSOR footage, and no "works with a real probe" claim | [HARDWARE.md](docs/HARDWARE.md), [CALIBRATION.md](docs/CALIBRATION.md) |
| **No live run of an LLM.** There is no Gemini key. Bedrock was tried on 20 December: after an IAM policy was added, model discovery works (Claude Sonnet 4.6 inference profiles listed as active in us-east-1), but every inference call is refused with `ValidationException: Operation not allowed`, so no model has run ([evidence](docs/evidence/aws/bedrock-access.md)). Drafting is tested with a scripted model only, and no real-provider evals have run. Polly has run for real since 20 December ([evidence](docs/evidence/aws/polly-speech-sample.md)), and Telegram was verified with a real message on 20 December ([evidence](docs/evidence/aws/telegram-real-send.md)). | Drafting uses the cited template. Delivery is a dry run unless `DELIVERY_MODE=live`; without AWS credentials the voice note is a labelled placeholder tone | [FAILURES.md](docs/FAILURES.md), [SECURITY.md](docs/SECURITY.md) |
| **Audio clips need durable storage for Lambda.** Locally the cache is `var/audio`; in the Lambda it is `/tmp/pala/audio`, which each container has separately and loses when recycled, so the dashboard's audio link can miss. Telegram is unaffected: it receives the clip itself. The dead-letter log of sends that ran out of retries is in the same place (`/tmp/pala/dead-letter.ndjson`), so on Lambda it is lost when a container is recycled. | Must be decided before deployment (for example S3 for clips, and the table or CloudWatch for dead letters) | [ARCHITECTURE.md](docs/ARCHITECTURE.md#aws-mapping) |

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
