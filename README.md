<p align="center">
  <img src="docs/images/film/hero-cold-open.jpg" alt="Pala: one cold night, one field, one warning" width="100%">
</p>

<h1 align="center">Pala · पाला</h1>

<p align="center">
  <b>A field-level frost alert for potato farmers in Uttar Pradesh.</b><br>
  A probe in the field watches the evening cool down. Pala estimates tonight's minimum hours before
  dawn, then warns the farmer in Hindi, by text and voice, on Telegram.
</p>

<p align="center">
  <a href="https://dz6v52gxcvvzetjfi3ckaow7tm0vsyrs.lambda-url.us-east-1.on.aws/"><img alt="Live dashboard on AWS" src="https://img.shields.io/badge/live%20dashboard-AWS%20Lambda-5BD39A?style=for-the-badge&logo=amazonwebservices&logoColor=white"></a>
  <a href="https://t.me/ThreeAMAlertDemoBot"><img alt="Telegram bot" src="https://img.shields.io/badge/telegram-@ThreeAMAlertDemoBot-5EB5F7?style=for-the-badge&logo=telegram&logoColor=white"></a>
</p>
<p align="center">
  <img alt="AWS SAM" src="https://img.shields.io/badge/infra-AWS%20SAM-F2B544?style=flat-square">
  <img alt="Node.js 20 or 22" src="https://img.shields.io/badge/node-20%20%7C%2022-8FD8FF?style=flat-square&logo=nodedotjs&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-8FD8FF?style=flat-square&logo=typescript&logoColor=white">
  <img alt="690 tests pass" src="https://img.shields.io/badge/tests-690%20passed%20%C2%B7%201%20skipped-5BD39A?style=flat-square">
  <img alt="Licence Apache-2.0" src="https://img.shields.io/badge/licence-Apache--2.0-93A1B8?style=flat-square">
</p>

<p align="center">
  <a href="#try-it-now">Try it</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#pala-on-aws">AWS</a> ·
  <a href="#the-telegram-bot">Telegram bot</a> ·
  <a href="#the-hardware">Hardware</a> ·
  <a href="#the-evidence">Evidence</a> ·
  <a href="#run-it-locally-five-commands">Run locally</a>
</p>

Built for the **WeMakeDevs x AWS Builder Center Winter Hacks** (December 2026). Every alert is built
only from cited advisories, mainly ICAR-CRIDA and India Meteorological Department agromet bulletins.

> [!IMPORTANT]
> **What is live today.** The whole backend was deployed to AWS (us-east-1) on 20 December 2026
> and runs there now, in **simulated mode**, the template's safe default. That covers API Gateway,
> one Lambda that runs the whole product, DynamoDB, S3, CloudWatch alarms and the dashboard on its
> own Lambda.
> - Answering from outside: the [dashboard](https://dz6v52gxcvvzetjfi3ckaow7tm0vsyrs.lambda-url.us-east-1.on.aws/), the API's `/health` and the key-guarded reads. One prediction from the live Open-Meteo forecast is also there.
> - Telegram delivery and Amazon Polly speech both ran for real, from the local API on 20 Dec 2026. On AWS, delivery is still a dry run.
> - No field sensor is connected yet, and no reading or alert has been written to the live stack.
>
> The [full status table](#what-has-been-verified-on-the-live-stack) and the evidence are below.
> Nothing here is claimed beyond what [docs/evidence](docs/evidence/README.md) shows.

---

## Contents

- [The problem](#the-problem)
- [The idea](#the-idea)
- [Try it now](#try-it-now)
- [How it works](#how-it-works)
- [Pala on AWS](#pala-on-aws)
- [The Telegram bot](#the-telegram-bot)
- [The hardware](#the-hardware)
- [The evidence](#the-evidence)
- [Run it locally (five commands)](#run-it-locally-five-commands)
- [Checks](#checks)
- [Documents](#documents)
- [What comes next](#what-comes-next)
- [Data attribution and licence](#data-attribution-and-licence)

---

## The problem

<img src="docs/images/film/threat-grid-zoom.jpg" alt="One forecast grid cell holds many fields; Pala watches this field, tonight" width="100%">

A clear, calm winter night can push a potato field below the danger line around dawn.
- **Forecasts are too coarse and too early.** District forecasts cover a whole grid cell, many fields at once, and are issued a day earlier.
- **Protection needs warning.** The advised measures, a light irrigation or smoke around the field, need a few hours' notice that is specific to the field.

Pala's bet is that the field's own cooling curve, read from sunset onward, firms up the estimate
for that one field as the night goes on.

## The idea

<img src="docs/images/film/idea-three-steps.jpg" alt="Reads the field, estimates tonight's minimum, warns in Hindi" width="100%">

| 1. Reads the field | 2. Estimates tonight's minimum | 3. Warns in Hindi |
|---|---|---|
| An ESP32 and a waterproof DS18B20 probe post the temperature every minute from sunset. | A cooling-curve fit is blended with a regression and the Open-Meteo forecast. The result is a minimum with an honest range. | A Telegram text and a voice note in Hindi, built only from cited ICAR-CRIDA and IMD advice. |

## Try it now

| | Where | What you see |
|---|---|---|
| 🌐 | **[Live dashboard](https://dz6v52gxcvvzetjfi3ckaow7tm0vsyrs.lambda-url.us-east-1.on.aws/)** | The real deployment on AWS, badged **SIMULATED**. **Tonight** (Hindi by default) shows the estimate and the risk level; **Why** shows the per-model table and the cited advisories; **Evidence** shows the backtest. The live stack has no readings yet, so Tonight shows the forecast-only estimate and "waiting for the first reading". |
| 💬 | **[@ThreeAMAlertDemoBot](https://t.me/ThreeAMAlertDemoBot)** | Pala's Telegram bot. Real alerts were delivered through it on 20 Dec 2026. Alerts go only to the configured chat, and the bot answers `/start` only while the author's API runs with live delivery. [Details below](#the-telegram-bot). |
| 💻 | **[Run it locally](#run-it-locally-five-commands)** | Five commands, no keys, no cloud account: play a whole frost night in seconds and watch every alert. |

| Tonight (phone, Hindi) | Why | Evidence |
|---|---|---|
| ![Tonight on a phone](docs/screenshots/tonight-phone.png) | ![Why page](docs/screenshots/why-1080p.png) | ![Evidence page](docs/screenshots/evidence-1080p.png) |

<details>
<summary><b>The Tonight page on a simulated frost night (desktop)</b></summary>

![Tonight page on a simulated frost night, desktop](docs/screenshots/tonight-1080p.png)

</details>

---

## How it works

<img src="docs/images/data-pipeline.svg" alt="Ten stages from a reading to a warning" width="100%">

One reading takes this path, stage by stage:

| # | Stage | What it does | Code |
|---|---|---|---|
| 1 | Readings in | The probe, the simulator or a replay posts `POST /readings` with its own `x-api-key` | `firmware/pala_probe_v1`, `packages/sim` |
| 2 | Ingest | Validates every reading with zod, flags faults and late data, and stores each reading once (idempotent) | `services/api` |
| 3 | Scheduler | Runs a prediction every 30 minutes of data time or wall time; runs never overlap | `services/api` |
| 4 | Prediction engine | Fits the cooling curve and blends it with a regression and the Open-Meteo forecast. The result is an empirical band plus a radiation-frost gate (clear, calm nights) | `packages/core/src/model` |
| 5 | Risk tracker | Confirms a level over two runs; a downgrade needs a 0.5 °C margin | `packages/core/src/model/risk-tracker.ts` |
| 6 | Notification policy | Alert, escalation, updates for worse news only, de-escalation, all-clear; never a repeat | `packages/delivery/src/policy.ts` |
| 7 | Advisory agent | Strands Agents SDK; drafts only from the cited advisory table, falls back to a fixed Hindi template | `packages/agent` |
| 8 | Hindi speech | Amazon Polly, neural voice Kajal, cached by a hash of the text | `services/api` |
| 9 | Delivery | Telegram `sendMessage` + `sendVoice`, retry with back-off, dead letters | `packages/delivery` |
| 10 | Dashboard | Next.js 16, served through a read-only proxy that holds the read key | `apps/web` |

**One code path.** The same handlers run under Express (`npm run dev`), `sam local` and AWS Lambda.
The details are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): the data flow, the trust
boundaries, and how each part maps to AWS.

<details>
<summary><b>The same flow as a Mermaid chart</b></summary>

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

</details>

---

## Pala on AWS

<img src="docs/images/aws-architecture.svg" alt="Pala AWS architecture with the status of every service" width="100%">

The whole product is one AWS SAM template, [`template.yaml`](template.yaml). **The author deployed it
on 20 December 2026**, by hand, with help from an AI coding agent (Antigravity), to `us-east-1`. The
build machine's own identity had been refused ([history](docs/evidence/aws/deployment-blocked.md)).
The colours in the diagram are the honest status of each service; the tables below give the evidence.

<details>
<summary><b>How the stack appears in the product film</b></summary>

| The services | Inside the Lambda |
|---|---|
| ![AWS services as drawn in the film](docs/images/film/aws-live-architecture.jpg) | ![The pipeline inside the Pala API function](docs/images/film/aws-lambda-pipeline.jpg) |

The film tags every deployed service "LIVE". The diagram above is stricter: it separates what has
answered from outside from what is deployed but not yet exercised on AWS.

</details>

### What the template creates

| Resource | AWS service | Configuration |
|---|---|---|
| `Api` | **API Gateway HTTP API** | One route, `/{proxy+}` ANY, into the function. Edge throttling: burst 20, 10 requests a second, to blunt key guessing. Access logs record request id, IP, route, status and latency, and never headers, query strings or bodies, so keys and readings stay out of logs |
| `ApiFn` | **AWS Lambda** | Node.js 22, x86_64, 512 MB, 30 s timeout. Runs the whole product: ingest, prediction, risk tracking, alerting, drafting, Polly speech, delivery and the dashboard's read routes. Optional permissions boundary |
| `PredictionSchedule` | **EventBridge Scheduler** | `rate(30 minutes)` into the function, **enabled only when `DataMode=live`**. Simulated and replayed nights run on data time instead |
| `PalaTable` | **Amazon DynamoDB** | Table `pala`, single-table design (PK/SK), on-demand. TTL: readings 7 days, alert claims 3 days. Point-in-time recovery, encrypted at rest, `DeletionPolicy: Retain` |
| `AudioBucket` + policy | **Amazon S3** | Voice clips. Private (all public access blocked), AES-256 encryption, a bucket policy that refuses non-TLS requests, 30-day expiry, `Retain` |
| (IAM call) | **Amazon Polly** | `SynthesizeSpeech` with the neural voice Kajal, in `PollyRegion` |
| `/pala/*` | **SSM Parameter Store** | SecureString secrets read at cold start (`SecretsSource=ssm`, the default) |
| `ApiFnLogs`, `ApiAccessLogs` | **CloudWatch Logs** | Function and API logs, with retention set by `LogRetentionDays`. Dead letters are written here too |
| `ErrorLogMetric`, `ScheduledRunMetric` | **CloudWatch metrics** | Metric filters `Pala/ErrorLogLines` and `Pala/ScheduledRuns` |
| 3 alarms | **CloudWatch alarms** | `ErrorLogAlarm` (any error line), `FunctionErrorAlarm` (failed invocations), `ScheduleHeartbeatAlarm` (the schedule stopped running) |
| `AlarmTopic` | **Amazon SNS** | Alarm notifications, with an optional email subscription (`AlarmEmail`) |
| (optional) | **Amazon Bedrock** | Only with `LlmProvider=bedrock`: invoke on one Claude inference profile, through the Strands Agents SDK |
| Dashboard | **Lambda function URL** | The Next.js 16 standalone server, deployed separately. It adds the read key on the server, so the key never reaches a browser |

Outputs: `ApiUrl`, `AudioBucketName`, `FunctionName`, `FunctionLogGroup`. Parameters with safe
defaults: `DataMode=simulated`, `DeliveryMode=dry-run`, `LlmProvider=template`,
`PredictionIntervalMinutes=30`, `SecretsSource=ssm`.

### What has been verified on the live stack

Checked from outside, without any key, on 20 December 2026
([evidence](docs/evidence/aws/deployment-live.md)), and again through the dashboard at about 19:27 IST:

| Check | Result | What it proves |
|---|---|---|
| API `GET /health` | `200 {"status":"ok"}` | API Gateway → Lambda works |
| API `GET /status`, `/predictions/latest` with no key | `401` | Every read needs the read key |
| Dashboard `/`, `/why`, `/evidence`, `/demo` | `200` | The Next.js server runs in its own Lambda |
| Dashboard `/api/pala/status` | `200`, `dataMode: simulated`, `deliveryMode: dry-run`, `llmProvider: template` | The dashboard's server holds the read key and adds it; the stack runs on the safe defaults |
| Dashboard `/api/pala/predictions/latest` | One prediction, 09:57 UTC on 20 Dec 2026: model M3, GREEN, minimum 8.45 °C (band 6.83 to 10.04 °C), from the Open-Meteo forecast with 0 readings | The deployed engine ran and called Open-Meteo. What triggered that run was not recorded |
| Readings and alerts | `count: 0` for both | Nothing has been posted to the live stack yet |
| Browser bundles | Neither the read key nor the API hostname appears in the 10 JS bundles | The key stays server-side |
| Response headers | `x-frame-options: DENY`, `nosniff`, `strict-origin-when-cross-origin` | No HSTS or CSP header yet |
| Lighthouse, mobile | Accessibility 100, best practices 100, SEO 60 (deliberate `noindex`) | |

**Proved elsewhere, not yet on the live stack:**
- The full product under `sam local` with DynamoDB Local, including readings written through the emulated Lambda and the schedule invoked locally ([evidence](docs/evidence/aws/sam-full-product.md)).
- Amazon Polly speaking real alerts, from the local API with AWS credentials ([evidence](docs/evidence/aws/polly-speech-sample.md)).
- Real Telegram sends ([evidence](docs/evidence/aws/telegram-real-send.md)).

### What is not live yet, and how to switch it on

| Not yet | Why | How to switch it on |
|---|---|---|
| Readings, alerts and Polly clips in S3 on AWS | No reading has been posted to the deployed API | Post a simulated night with the deployed device key: [DEPLOYMENT.md, "Fill the live dashboard"](docs/DEPLOYMENT.md#fill-the-live-dashboard-with-a-simulated-night). The `/demo` controls play in the background, which a frozen Lambda does not do |
| Telegram from AWS | `DeliveryMode=dry-run`, by design | Put the bot token and chat id in SSM, then redeploy with `DeliveryMode=live` |
| `/start` replies from AWS | The deployed Lambda has no Telegram webhook | Not built yet; today only the local API answers `/start`, by long polling |
| The schedule | `DataMode=simulated` keeps it off, by design | `DataMode=live`, only once a real probe posts |
| Bedrock drafting | Model discovery works; inference was refused (`Operation not allowed`) for the account ([evidence](docs/evidence/aws/bedrock-access.md)) | Account-level Bedrock access. Until then the cited Hindi template drafts every alert |
| A field sensor | The probe is not yet built or placed in a field | See [The hardware](#the-hardware) |
| Alarms firing, alarm email | Nothing has failed, and no email was recorded | `AlarmEmail=…` on deploy, then confirm the SNS email |

Not recorded during the manual deployment: the deploying identity, the exact parameters, and
whether the permissions boundary was used.

### Security and hardening

- **Keys at every door.**
  - `POST /readings` needs a per-device `x-api-key`.
  - Every GET except `/health` needs `x-read-key`, which only the dashboard's server holds.
  - Admin routes need the admin key. The server refuses `replace-with-…` placeholder keys.
- **Least-privilege IAM.**
  - DynamoDB: `GetItem`, `PutItem`, `UpdateItem`, `DeleteItem` (only to give back an alert claim) and `Query`, on this table only.
  - Polly: `SynthesizeSpeech` in `PollyRegion`.
  - SSM: `GetParameters` under the secrets prefix.
  - Bedrock invoke on one inference profile, and only with `LlmProvider=bedrock`.
  - Deployer policies and a workload permissions boundary are in [docs/deploy](docs/deploy/README.md).
- **Secrets are never in the template.**
  - With `SecretsSource=ssm`, the function reads SecureString parameters at cold start:
    - `/pala/device-api-keys`, `/pala/admin-api-key`, `/pala/read-api-key` (required);
    - `/pala/telegram-bot-token`, `/pala/telegram-chat-id`, `/pala/gemini-api-key` (each only if used).
  - The NoEcho parameters exist only for `sam local`.
- **No duplicate alerts.** Before an alert is drafted, its run must win a conditional DynamoDB write, keyed by night, message kind, level and a 10-minute window. Overlapping runs cannot both send. If a send fails, the claim is given back.
- **Failures are loud.**
  - A failed prediction run fails the invocation, which the `Errors` alarm counts.
  - A failed alert is logged as an error, which `ErrorLogAlarm` counts.
  - A stopped schedule trips the heartbeat alarm.
- **Data survives.** The table and the bucket are retained on stack delete, and the table has point-in-time recovery.

### Cost

About **$2.50 a month for the backend** for one field: one probe posting every minute, the schedule
running all month, about 180 voice alerts and a dashboard open two hours a day. The breakdown, with
the price sources, is in [DEPLOYMENT.md](docs/DEPLOYMENT.md#monthly-cost-estimate-one-field-us-east-1-no-free-tier-assumed).

### Deploy it yourself

```bash
npm ci && npm run build:lambda && sam build
sam deploy \
  --stack-name pala-prod \
  --role-arn arn:aws:iam::ACCOUNT_ID:role/PalaCloudFormationExec \
  --s3-bucket pala-deploy-artifacts-ACCOUNT_ID-REGION \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides DataMode=simulated DeliveryMode=dry-run LlmProvider=template \
    PermissionsBoundaryArn=arn:aws:iam::ACCOUNT_ID:policy/PalaWorkloadBoundary
```

Store the secrets in SSM first. The full runbook, with the least-privilege deployer role, the
permissions boundary, verification, rollback and monitoring, is
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## The Telegram bot

<img src="docs/images/film/telegram-bot.jpg" alt="The warning on Telegram: /start, a Hindi WATCH message and a voice note" width="100%">

**Bot: [@ThreeAMAlertDemoBot](https://t.me/ThreeAMAlertDemoBot)**. Telegram is Pala's only channel.
Each warning is a **Hindi text message plus a voice note** spoken by Amazon Polly (Kajal). The text is
built only from the cited advisory table (ICAR-CRIDA, IMD).

### One night, five kinds of message

<img src="docs/images/alert-lifecycle.svg" alt="Alert, escalation, update, de-escalation and all-clear across one night" width="100%">

| Message | When | Rule |
|---|---|---|
| **Alert** | The confirmed level first becomes WATCH or DANGER | Confirmed over two runs, so one noisy reading cannot wake a farmer |
| **Escalation** | WATCH → DANGER | Sent at once, even inside the cooldown |
| **Update** | The minimum is at least 1 °C colder than the coldest already announced | Worse news only, at least 45 minutes after the last message |
| **De-escalation** | A lower level is confirmed | A downgrade needs a 0.5 °C margin |
| **All-clear** | After sunrise | Only if a warning went out that night |

The same message is never sent twice: same night, kind, level and rounded minimum.

### What has really been sent

On **20 December 2026**, from the author's machine ([evidence](docs/evidence/aws/telegram-real-send.md)):
- **A test message and voice note.** The Bot API answered `ok`, `message_id` 4 and 5. The Polly MP3 was accepted as a voice note.
- **A simulated frost night through the real policy, with live delivery in demo-safe mode** (3 real sends an hour).
  - The phone received the **alert (WATCH)**, the **escalation (DANGER)** and the **all-clear (GREEN)**, each as text plus voice.
  - The policy's other three messages stayed dry runs, and a repeat take sent nothing.

### `/start`

With live delivery, the local API answers `/start` in private chats, in Hindi and English:

> नमस्ते! यह पाला है: आलू के खेत के लिए पाले की चेतावनी। रात में पाला पड़ने का खतरा होने पर यहाँ
> हिंदी में संदेश और आवाज़ वाली चेतावनी आएगी, ICAR-CRIDA और IMD की सलाह के साथ।
>
> *Hello! This is Pala, a frost alert for potato fields. When frost is likely tonight, a Hindi text
> and voice alert arrives here, based on ICAR-CRIDA and IMD advice.*

**Honest limits.**
- The bot replies only while the author's API runs with live delivery. The deployed Lambda has no webhook, so `/start` sent at other times gets no answer.
- Alerts go only to the configured `TELEGRAM_CHAT_ID`, not to everyone who opens the bot.
- `/start` stores nothing and logs only counts.

To run your own bot, see [docs/TELEGRAM.md](docs/TELEGRAM.md). A checklist for recording a demo is in
[docs/TELEGRAM_DEMO_CHECKLIST.md](docs/TELEGRAM_DEMO_CHECKLIST.md).

---

## The hardware

<img src="docs/images/hardware-wiring.svg" alt="ESP32 to DS18B20 wiring with the 4.7 kΩ pull-up, the radiation shield and the firmware loop" width="100%">

| Part | Notes |
|---|---|
| ESP32 dev board (e.g. ESP32-DevKitC) | 3.3 V logic, Wi-Fi |
| Waterproof DS18B20 | Stainless tip, about 1 m of cable. Usually red VDD, black GND, yellow DATA; confirm on the datasheet |
| 4.7 kΩ resistor | Pull-up between DATA and 3.3 V. **Required**: without it the probe reads −127 °C |
| USB cable, optional power bank | A data-capable cable for flashing; a power bank for a night in the field |
| Radiation shield | 4–6 stacked white plates or cups about 2 cm apart, with the probe hanging in the middle. Improvised, not a Stevenson screen |

- **Wiring.** DATA goes to GPIO 4, which is not a strapping pin (avoid 0, 2, 5, 12 and 15). Power the probe from 3V3, not 5 V.
- **Placement.** The lowest spot of the field, where cold air pools, away from walls, tube wells, buildings and trees. The height is recorded as `heightCm` (`PALA_HEIGHT_CM`).
- **Firmware v1** ([`firmware/pala_probe_v1`](firmware/pala_probe_v1)):
  - samples every 60 s, with UTC timestamps from NTP;
  - posts to the Pala API with its own device key;
  - backs off from 2 s to 5 min when a post fails;
  - buffers up to 360 readings (six hours) in a ring buffer and resends them in order; a full buffer drops the oldest.
  - Secrets live in `secrets.h`, copied from `secrets.example.h`.

**Status.** The firmware compiles (arduino-cli, 19 Dec 2026). It has not yet run in a field, and the
shield is not yet built. The build guide and calibration are in
[docs/HARDWARE.md](docs/HARDWARE.md) and [docs/CALIBRATION.md](docs/CALIBRATION.md).

<img src="docs/images/film/probe-design.jpg" alt="The probe design: ESP32, DS18B20 in a ventilated shield, buffered posting to the Pala API" width="100%">

---

## The evidence

| Error falls through the night | Better than a day-old forecast | Tested |
|---|---|---|
| ![1.16 °C at sunset to 0.57 °C twelve hours later](docs/images/film/evidence-error.jpg) | ![20% lower error at sunset, 61% by the end of the night](docs/images/film/evidence-vs-forecast.jpg) | ![690 automated tests pass](docs/images/film/evidence-tests.jpg) |

What the evidence says, and what it does not, is set out in [docs/CLAIMS.md](docs/CLAIMS.md):

- **Error falls through the night.** Against ERA5 reanalysis for one grid cell, Pala's average error falls from **1.16 °C at sunset to 0.57 °C twelve hours later**, over 250 held-out nights.
- **Better than a day-old forecast.** Compared with the minimum of a forecast issued a day earlier, its error is **20% lower at sunset and 61% lower by the end of the night**.
- **Tested.** **690 automated tests pass** (1 skipped): `npm test`, re-run on 20 Dec 2026.
- **The limits.** No field sensor has been tested yet, and no held-out night reached frost. The thresholds (WATCH 4 °C, DANGER 2 °C) are unverified placeholders awaiting agronomist review.

| A real historic night, replayed | A scripted frost night, simulated |
|---|---|
| ![REPLAY: 11 January 2017 from ERA5, never below the danger line](docs/images/film/night-replay.jpg) | ![SIMULATED: WATCH at 22:00, DANGER at 00:00](docs/images/film/night-simulated.jpg) |

### Real, simulated and replayed

Every screen and message carries one of three badges:

| Badge | Data | Used for |
|---|---|---|
| LIVE SENSOR | The ESP32 + DS18B20 probe (`firmware/pala_probe_v1`) | The real system; no field night recorded yet |
| SIMULATED | Scripted cooling curves with injected faults | Demos and pipeline tests, never model evidence |
| REPLAY | ERA5 reanalysis nights, hourly, interpolated to 1 min | Showing the engine on real historic nights |

The policy is set out in [docs/PROVENANCE.md](docs/PROVENANCE.md).

---

## Run it locally (five commands)

You need:
- git;
- Node.js 20 or newer with npm (tested on 22.23 and 20.20);
- network access for the install;
- two terminals.

No keys or cloud account are needed.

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

**What the demo uses.**
- **Data:** everything is badged **SIMULATED**.
- **Delivery:** a dry run.
- **Voice note:** a labelled placeholder tone. If AWS credentials are configured, Amazon Polly speaks every alert ([evidence](docs/evidence/aws/polly-speech-sample.md)).
- **Drafter:** the fixed Hindi template, and /why says so.

**A real historic night.** Stop the API and start it again in replay mode, then pick a night on the
demo page. Replays are badged **REPLAY**.

```bash
DATA_MODE=replay DEVICE_API_KEYS=replay-farrukhabad:local-device-key ADMIN_API_KEY=local-admin-key npm run dev
```

**A `.env` file instead of inline values.** Copy `.env.example` and replace every `replace-with-…`
key: the server refuses the placeholders.

**The optional parts.** Each one is optional. See [docs/SETUP.md](docs/SETUP.md).
- **Live delivery** needs a Telegram bot token and chat id, plus the opt-in `DELIVERY_MODE=live`.
  On simulated or replayed nights it runs in demo-safe mode, so repeated takes do not message the
  phone again ([docs/TELEGRAM.md](docs/TELEGRAM.md)).
- **Real speech** needs AWS credentials for Polly.
- **An LLM drafter** needs a Gemini key or Bedrock access.

<details>
<summary><b>Troubleshooting</b></summary>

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

</details>

## Checks

```bash
npm test            # unit and integration tests (vitest): 690 passed, 1 skipped, 94 files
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
| Deploying, verifying, rolling back, cost | [DEPLOYMENT.md](docs/DEPLOYMENT.md) |
| Model and thresholds | [MODEL.md](docs/MODEL.md), [THRESHOLDS.md](docs/THRESHOLDS.md) |
| Evidence and allowed claims | [evidence/README.md](docs/evidence/README.md), [CLAIMS.md](docs/CLAIMS.md) |
| AWS evidence, run by run | [evidence/aws](docs/evidence/aws/README.md) |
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
| Testing with five people (protocol, no results yet) | [USER_TESTING.md](docs/USER_TESTING.md) |
| How to contribute | [CONTRIBUTING.md](CONTRIBUTING.md) |
| Code of conduct | [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) |

## What comes next

<img src="docs/images/film/next-field-pilot.jpg" alt="Next: a real potato field, a pilot with farmers and a probe in the soil" width="100%">

**Today:** live on AWS, with simulated and replayed data. **Next:** a real potato field.
1. Build the shield and place the probe in a field.
2. Switch the stack to `DataMode=live` and `DeliveryMode=live`.
3. Have an agronomist review the thresholds and the Hindi text.
4. Run a pilot with farmers. [USER_TESTING.md](docs/USER_TESTING.md) has the protocol; there are no results yet.

Open items are tracked in [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

## Data attribution and licence

Weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0). Historic nights use ERA5
reanalysis from the Copernicus Climate Change Service. This repository contains modified
Copernicus Climate Change Service information. Details and citations are in [data/README.md](data/README.md).

**Images.**
- The stills in `docs/images/film/` come from Pala's product film. Its footage is from Pexels, the voices are Amazon Polly (synthetic), and the music is original.
- The diagrams in `docs/images/*.svg` were drawn for this README from `template.yaml`, the docs and the firmware.

Apache-2.0. Third-party data and libraries are listed in [THIRD_PARTY.md](THIRD_PARTY.md).
