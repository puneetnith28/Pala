# Architecture

Pala turns one probe in one field into a Hindi frost warning, hours before the frost. Every
stage runs locally with no keys: a simulator or an ERA5 replay can stand in for the probe, the in-memory store
for DynamoDB, a cited template for the LLM, a placeholder clip for Polly, and dry-run delivery for Telegram.
Each stand-in is labelled wherever it appears.

## Data flow

```mermaid
flowchart LR
  subgraph Field
    P[ESP32 + DS18B20 probe<br/>firmware/pala_probe_v1]
  end
  subgraph StandIns["Stand-ins (always badged)"]
    S[Simulator<br/>packages/sim]
    R[ERA5 replay<br/>data/replays]
  end
  P -- "POST /readings<br/>x-api-key" --> API
  S -- same route --> API
  R -- same route --> API
  subgraph API["API · services/api (Lambda-style handlers)"]
    I[Ingest + validation<br/>idempotent store] --> SCH[Scheduler<br/>data time or wall clock]
    SCH --> PR[Prediction engine<br/>packages/core]
    PR --> RT[Risk tracker<br/>hysteresis]
    RT --> POL[Notification policy<br/>packages/delivery]
    POL --> AG[Advisory agent<br/>packages/agent<br/>cited table only]
    AG --> SP[Hindi speech<br/>Polly or placeholder]
    SP --> DL[Delivery<br/>Telegram or dry-run<br/>retry + dead letters]
  end
  F[Open-Meteo forecast<br/>disk cache, stale fallback] --> PR
  DB[(DynamoDB<br/>or in-memory)] <--> API
  API -- "read-only proxy<br/>allowlisted GETs" --> WEB[Dashboard · apps/web<br/>Next.js]
  DL --> T[Farmer's phone<br/>Telegram text + voice]
```

| Stage | Code | What it does | Docs |
|---|---|---|---|
| Probe | `firmware/pala_probe_v1` | Reads a DS18B20 at 1 min, buffers when Wi-Fi drops, posts JSON with its own key | [HARDWARE.md](HARDWARE.md), [PAYLOAD.md](PAYLOAD.md) |
| Ingest | `services/api/src/handlers` | Validates the payload with zod, flags faults and late data, and stores each reading once | [BACKEND.md](BACKEND.md), [DATA_MODEL.md](DATA_MODEL.md) |
| Scheduler | `services/api/src/scheduler` | Runs predictions every 30 min of data time (simulated or replay) or wall time (live). Runs never overlap. | [BACKEND.md](BACKEND.md) |
| Prediction | `packages/core/src/model` | Fits the cooling curve, blends it with a regression and the forecast, and produces an empirical band and a radiation-frost gate | [MODEL.md](MODEL.md), [THRESHOLDS.md](THRESHOLDS.md) |
| Risk tracker | `packages/core/src/model/risk-tracker.ts` | Confirms a level over two runs; a downgrade needs a 0.5 °C margin | [THRESHOLDS.md](THRESHOLDS.md) |
| Policy | `packages/delivery/src/policy.ts` | Sends an alert, an escalation, updates for worse news only, a de-escalation and an all-clear, never a repeat | [THRESHOLDS.md](THRESHOLDS.md) |
| Agent | `packages/agent` | A Strands agent drafts Hindi and English text from the cited advisory table only. Output is validated; on any failure or timeout it falls back to a template. | [AGENT_SAFETY.md](AGENT_SAFETY.md) |
| Speech and delivery | `packages/delivery` | Synthesises Hindi speech with Polly (cached by text hash), sends a Telegram text and a voice note, retries with back-off, and keeps a dead-letter log | [FAILURES.md](FAILURES.md) |
| Dashboard | `apps/web` | Tonight, Why, Evidence and a hidden Demo page, served through a read-only same-origin proxy | [UX.md](UX.md) |

The handlers in `services/api` are plain `(event) => result` functions. The same functions run
behind Express (`npm run dev`), `sam local` and the deployed AWS Lambda, so the local and
cloud paths cannot drift apart.

## AWS mapping

**Deployed on 20 Dec 2026, in simulated mode** ([evidence](evidence/aws/deployment-live.md)). "Deployed" below means the resource is in the live stack. Where it has not yet been exercised there, the row says so.

| Component | AWS service | Local stand-in | Status |
|---|---|---|---|
| HTTP API | API Gateway (HTTP API) + Lambda, `template.yaml` | Express adapter | Verified on 20 Dec 2026 under `sam local start-api` (SAM CLI 1.175.0, `nodejs22.x`) against DynamoDB Local, with `npm run aws:local` and its smoke test ([evidence](evidence/aws/sam-local-stack.md)); `sam validate --lint` and `sam build` pass. **Deployed** 20 Dec 2026 ([evidence](evidence/aws/deployment-live.md)). |
| Storage | DynamoDB single table, on demand | In-memory repository | Repository tested against DynamoDB Local (`npm run test:ddb`), and the emulated Lambda's data persists there across restarts (20 Dec 2026). In the deployed stack; no reading written there yet. |
| Prediction schedule | EventBridge Scheduler (`ScheduleV2` in `template.yaml`), every `PredictionIntervalMinutes` (30), enabled only for a live sensor | In-process interval or data-time scheduler | Defined; invoked locally with `sam local invoke` on 20 Dec 2026 ([evidence](evidence/aws/sam-full-product.md)); deployed but off, because the live stack runs in simulated mode |
| Alert drafting | Amazon Bedrock through the Strands Agents SDK (Gemini is also supported) | Cited template drafter | Code path written and tested with a scripted model; never run against a live model. On 20 Dec 2026 Bedrock model discovery worked but inference was refused (`ValidationException: Operation not allowed`) ([evidence](evidence/aws/bedrock-access.md)) |
| Hindi speech | Amazon Polly, neural voice Kajal (us-east-1) | Labelled placeholder MP3 | Ran for real on 20 Dec 2026 from the local API, every alert of a simulated night ([evidence](evidence/aws/polly-speech-sample.md)) |
| Audio cache | Private S3 bucket (`AudioBucket`, clips under `audio/`, 30-day expiry), shared by every Lambda container | `var/audio` on disk | Defined and unit-tested against a stand-in for S3; deployed, no clip written there yet ([DEPLOYMENT.md](DEPLOYMENT.md)) |
| Dead letters | CloudWatch Logs error lines (counted by an alarm); the failed alert is also stored in the table | `var/dead-letter.ndjson` | Deployed; no failed send there yet |
| Secrets | SSM Parameter Store SecureString under `/pala/`, read through the function's role | `.env` (gitignored) | Deployed; the read key evidently reaches the dashboard, the other reads are unverified |
| Dashboard hosting | AWS Amplify Hosting (planned) | `npm run dev:web` on port 3001 | Planned |
| Messaging | Telegram Bot API (not AWS) | Dry-run sender (the default) | Verified with a real message on 20 Dec 2026; real sends are opt-in and demo-safe ([evidence](evidence/aws/telegram-real-send.md)) |

## Real, simulated and replayed data

Every reading carries a `source`, and every screen shows a badge for it. The policy is set out in [PROVENANCE.md](PROVENANCE.md).

| Mode (`DATA_MODE`) | Badge | Where the numbers come from | Used for |
|---|---|---|---|
| `live` | LIVE SENSOR | The probe in the field | The real system. No field night has been recorded yet. |
| `simulated` | SIMULATED | Scripted cooling curves with injected faults (`packages/sim`) | Demos and pipeline tests. Never used for model evidence. |
| `replay` | REPLAY | Hourly ERA5 reanalysis for one grid cell, interpolated to 1 min | Showing the engine on real historic nights |

Model evidence uses held-out ERA5 winters only. See [evidence/README.md](evidence/README.md) and
[CLAIMS.md](CLAIMS.md).

## Trust boundaries

| Boundary | Control |
|---|---|
| Probe to API | A per-device key, checked in constant time; one key maps to exactly one device. Payloads are strict zod schemas, and bodies are capped at 8 KB. The API does no rate limiting of its own; API Gateway throttling is set in `template.yaml`. |
| Operator to API | `x-admin-key` on `/admin/*` (manual runs and demo controls). Admin routes are disabled when the key is unset. |
| Browser to dashboard | Read-only GET proxy with a path and query allowlist. Demo actions need `DEMO_ACCESS_KEY` and are rate limited. The admin key stays on the server. |
| Data to LLM | The model sees a structured snapshot and the cited advisory table, never free text from outside. Its output must cite table ids and match the confirmed risk, or the template is used. |
| Logs | Field names that look secret are redacted. Telegram errors carry the method and status only. Dead letters never hold tokens or chat ids. |
