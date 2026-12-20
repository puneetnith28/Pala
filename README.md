# Pala

**A field-level frost alert for potato farmers in Uttar Pradesh.**

A temperature probe in the field watches the evening cool down. Pala estimates tonight's minimum
from that cooling curve, hours before dawn. A Hindi voice and text alert then tells the farmer
what to do. Every alert is built only from cited advisories, mainly ICAR-CRIDA and India
Meteorological Department agromet bulletins.

Built for WeMakeDevs x AWS Builder Center Winter Hacks (December 2026). Nothing is deployed yet;
everything below runs locally.

![Tonight page on a simulated frost night, desktop](docs/screenshots/tonight-1080p.png)

## The problem

A clear, calm winter night can push a potato field below the danger line around dawn. District
forecasts cover a whole grid cell and are issued a day earlier. The advised protections, a light
irrigation or smoke around the field, need a few hours of warning that is specific to the field.
Pala's bet is that the field's own cooling curve, read from sunset onward, firms up the estimate
for that one field as the night goes on.

What the evidence says, and what it does not, is set out in [docs/CLAIMS.md](docs/CLAIMS.md). In short:

- Against ERA5 reanalysis for one grid cell, Pala's average error falls from 1.16 °C at sunset to 0.57 °C twelve hours later (250 held-out nights).
- Compared with the minimum of a forecast issued a day earlier, its error is 20% lower at sunset and 61% lower by the end of the night.
- No field sensor has been tested yet, and no held-out night reached frost.

## Run the demo (five commands)

You need git, Node.js 20 or newer with npm (tested on 22.23 and 20.20), network access for the
install, and two terminals. No keys or cloud account are needed.

```bash
# 1. Get the code and install
git clone https://github.com/puneetnith28/Pala.git
cd Pala
npm install

# 2. Terminal 1: the API in simulated mode, on port 3000
DATA_MODE=simulated DEVICE_API_KEYS=sim-farrukhabad:local-device-key ADMIN_API_KEY=local-admin-key npm run dev

# 3. Terminal 2: the dashboard on port 3001
PALA_API_URL=http://localhost:3000 DEMO_ACCESS_KEY=local-demo-access-key ADMIN_API_KEY=local-admin-key npm run dev:web

# 4. Play a frost night: open http://localhost:3001/demo, enter local-demo-access-key,
#    pick "calm-clear-frost", speed "max", then Start.

# 5. Watch it: open http://localhost:3001 (Tonight), then /why and /evidence.
```

Everything you see in this demo is badged **SIMULATED**. Delivery is a dry run. The voice note
is a labelled placeholder tone, unless AWS credentials are configured: then Amazon Polly speaks
every alert ([evidence](docs/evidence/aws/polly-speech-sample.md)). The drafter is the fixed
Hindi template, and /why says so. To replay a real historic night instead, stop the API and
start it again in replay mode, then pick a night on the demo page. Replays are badged **REPLAY**.

```bash
DATA_MODE=replay DEVICE_API_KEYS=replay-farrukhabad:local-device-key ADMIN_API_KEY=local-admin-key npm run dev
```

To use a `.env` file instead of inline values, copy `.env.example` and replace every
`replace-with-…` key: the server refuses the placeholders. Live delivery needs a Telegram bot
token and chat id plus the opt-in `DELIVERY_MODE=live`; on simulated or replayed nights it runs
in demo-safe mode, so repeated takes do not message the phone again
([docs/TELEGRAM.md](docs/TELEGRAM.md)). Telegram is the only channel: WhatsApp is a possible
future channel and is not implemented. Real speech needs AWS credentials for Polly, and an LLM
drafter needs a Gemini key or Bedrock access. Each one is optional. See [docs/SETUP.md](docs/SETUP.md).

| Tonight (phone, Hindi) | Why | Evidence |
|---|---|---|
| ![Tonight on a phone](docs/screenshots/tonight-phone.png) | ![Why page](docs/screenshots/why-1080p.png) | ![Evidence page](docs/screenshots/evidence-1080p.png) |

### Troubleshooting

- **`.env not found. Continuing without it.`** This is expected. The quick start passes every
  setting inline, so no `.env` file is needed.
- **`Generated AGENTS.md` when the dashboard starts.** Next.js writes this file. It is
  gitignored, so it does not change your checkout.
- **The demo stalls about 15 s on each alert, or the log shows `Could not load credentials`.**
  Pala uses Polly whenever it finds AWS credentials: `AWS_ACCESS_KEY_ID`, `AWS_PROFILE`, or a
  `~/.aws/credentials` file. Here it found a file or profile with no usable key, so every voice
  note waits for the AWS SDK to give up before falling back. Fix the profile, or start the API
  with `AWS_SHARED_CREDENTIALS_FILE=/nonexistent` to get the placeholder tone at once.
- **`EADDRINUSE` on port 3000 or 3001.** Another server, often an earlier run, holds the port.
  Find it with `ss -ltnp | grep ':3000 '` (or `lsof -i :3000` on macOS) and stop it.
- **`bad option: --env-file-if-exists`.** Your Node.js is too old. Install a current 20 or
  22 release.
- **Tonight shows UNKNOWN after a replay ends.** The replayed night ran past sunrise, so the
  estimate has moved on to the coming night, which has no readings yet. The night's alerts are
  still listed below. Press Reset on the demo page to play it again.

## How it works

```mermaid
flowchart LR
  P[Probe or labelled<br/>simulator / replay] -->|POST /readings| A[API: ingest, scheduler]
  A --> M[Prediction: cooling curve<br/>+ regression + forecast]
  M --> R[Risk tracker<br/>+ notification policy]
  R --> G[Advisory agent<br/>cited table only]
  G --> V[Hindi voice<br/>Polly]
  V --> T[Telegram text + voice]
  A --> D[Dashboard<br/>Next.js]
  F[Open-Meteo forecast] --> M
```

The details are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): the data flow, the trust boundaries, and
how each part maps to AWS.

### Where AWS fits

| Part | AWS service | Status |
|---|---|---|
| API | API Gateway + one Lambda running the whole product (`template.yaml`) | Run locally on 20 Dec 2026 with `sam local start-api` and DynamoDB Local (`npm run aws:local`, [evidence](docs/evidence/aws/sam-full-product.md)); **not deployed** |
| Storage | DynamoDB single table | Tested against DynamoDB Local, including data written through the emulated Lambda; AWS table planned |
| Schedule | EventBridge Scheduler | Defined in `template.yaml` (every 30 min, live sensor only) and invoked locally with `sam local invoke`; **not deployed** |
| Alert drafting | Amazon Bedrock via the Strands Agents SDK | Code written and tested offline with a scripted model. Bedrock tried on 20 Dec 2026: model discovery works, inference refused (`Operation not allowed`), so no model has run ([evidence](docs/evidence/aws/bedrock-access.md)) |
| Hindi voice | Amazon Polly (neural Kajal) | **Ran for real** on 20 Dec 2026, from the local API with AWS credentials ([evidence](docs/evidence/aws/polly-speech-sample.md)); not deployed |
| Dashboard | AWS Amplify Hosting | Planned |

### Deployment: not yet deployed

**`sam deploy` has not been run. No Pala stack, function, table or schedule exists in AWS.** A
deployment was authorised on 20 December 2026 but is blocked: the build machine's AWS identity
may not use CloudFormation, IAM, Lambda, API Gateway, DynamoDB, S3, Scheduler or SSM
([evidence](docs/evidence/aws/deployment-blocked.md)).
`template.yaml` is ready for a deployment and runs locally under `sam local`
([evidence](docs/evidence/aws/sam-full-product.md)):

- **One Lambda behind an HTTP API.** It runs the same product as `npm run dev`: ingest,
  prediction, alert drafting, Polly speech, delivery and the dashboard routes. API Gateway
  throttling stays at burst 20, 10 requests per second.
- **Safe defaults.** `DataMode=simulated`, `DeliveryMode=dry-run`, `LlmProvider=template`.
  `DATA_MODE` is a parameter now, not a fixed value.
- **An EventBridge Scheduler schedule** runs a prediction every `PredictionIntervalMinutes` (30).
  It is enabled only with `DataMode=live`; simulated and replayed nights run on data time.
- **Least-privilege IAM.**
  - DynamoDB: `GetItem`, `PutItem`, `UpdateItem`, `DeleteItem` (only to give back an alert claim) and `Query` on the table.
  - Polly: `SynthesizeSpeech` in `PollyRegion`.
  - SSM: `GetParameters` under the secrets prefix.
  - Bedrock, only with `LlmProvider=bedrock`: invoke on the `global.anthropic.claude-sonnet-4-6`
    profile and its model. Bedrock inference is still refused for this account, so that path has
    never run ([evidence](docs/evidence/aws/bedrock-access.md)).
- **Secrets are never in the template.** By default (`SecretsSource=ssm`) the function reads
  SecureString parameters at cold start: `/pala/device-api-keys`, `/pala/admin-api-key`,
  `/pala/read-api-key` (required), `/pala/telegram-bot-token`, `/pala/telegram-chat-id` and
  `/pala/gemini-api-key`, each only if used. The NoEcho parameters exist for `sam local`. A value passed that way lands in the
  function's environment, so do not use them for a real deployment.

- **Production hardening.**
  - Every GET except `/health` needs a read key (`x-read-key`), which only the dashboard's server
    holds.
  - Overlapping runs cannot send the same alert twice: a conditional DynamoDB write decides.
  - Voice clips go to a private S3 bucket, and dead letters to CloudWatch Logs.
  - The table and the bucket survive a stack delete, and the table has point-in-time recovery.
  - There are alarms on logged errors, failed invocations and a stopped schedule.

How to deploy, verify, roll back and monitor, and the monthly cost estimate (about $2.50 for
the backend): [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). None of it has run against AWS.

### Real, simulated and replayed

| Badge | Data | Used for |
|---|---|---|
| LIVE SENSOR | The ESP32 + DS18B20 probe (`firmware/pala_probe_v1`) | The real system; no field night recorded yet |
| SIMULATED | Scripted cooling curves with injected faults | Demos and pipeline tests, never model evidence |
| REPLAY | ERA5 reanalysis nights, hourly, interpolated to 1 min | Showing the engine on real historic nights |

The policy is set out in [docs/PROVENANCE.md](docs/PROVENANCE.md).

## Checks

```bash
npm test            # unit and integration tests (vitest)
npm run typecheck   # TypeScript, including the dashboard
npm run e2e         # full chain, offline: probe path -> prediction -> alert -> dashboard client
npm run failures    # failure-injection matrix
npm run soak        # a week of nights under dashboard polling
npm run evidence    # re-run the backtest and regenerate docs/evidence
```

The results are recorded in [docs/E2E.md](docs/E2E.md), [docs/FAILURES.md](docs/FAILURES.md),
[docs/SOAK.md](docs/SOAK.md) and [docs/SECURITY.md](docs/SECURITY.md).

## Documents

| Topic | Document |
|---|---|
| Scope and non-goals | [SPEC.md](docs/SPEC.md) |
| Architecture and AWS mapping | [ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Model and thresholds | [MODEL.md](docs/MODEL.md), [THRESHOLDS.md](docs/THRESHOLDS.md) |
| Evidence and allowed claims | [evidence/README.md](docs/evidence/README.md), [CLAIMS.md](docs/CLAIMS.md) |
| Agent safety | [AGENT_SAFETY.md](docs/AGENT_SAFETY.md) |
| Hardware and calibration | [HARDWARE.md](docs/HARDWARE.md), [CALIBRATION.md](docs/CALIBRATION.md) |
| Dashboard | [UX.md](docs/UX.md) |
| Hindi review | [HINDI_REVIEW.md](docs/HINDI_REVIEW.md) |
| AI tools used | [AI_USAGE_LOG.md](docs/AI_USAGE_LOG.md) |
| API and local runtime | [BACKEND.md](docs/BACKEND.md) |
| Telegram delivery setup | [TELEGRAM.md](docs/TELEGRAM.md) |
| Telegram demo recording checklist | [TELEGRAM_DEMO_CHECKLIST.md](docs/TELEGRAM_DEMO_CHECKLIST.md) |
| Recording the demo | [DEMO.md](docs/DEMO.md), [CAPTURE.md](docs/CAPTURE.md) |
| Submission writeup | [WRITEUP.md](docs/WRITEUP.md) |
| Known issues and open items | [KNOWN_ISSUES.md](KNOWN_ISSUES.md) |
| Submission checklist | [SUBMISSION.md](docs/SUBMISSION.md) |

## Data attribution

Weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0). Historic nights use ERA5
reanalysis from the Copernicus Climate Change Service. This repository contains modified
Copernicus Climate Change Service information. Details and citations are in [data/README.md](data/README.md).

## Licence

Apache-2.0. Third-party data and libraries are listed in [THIRD_PARTY.md](THIRD_PARTY.md).
