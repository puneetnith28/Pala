# Backend

Lambda-style handlers in `services/api`. The same handler functions run under three entry
points with no code changes:

| Entry point | Use | Adapter |
|---|---|---|
| Express server (`npm run dev`) | Primary local development server, port 3000 | `src/http/express-adapter.ts` |
| `sam local start-api` | Local emulation of API Gateway + Lambda (needs Docker and SAM CLI) | `template.yaml` |
| Vitest | Handler and contract tests | Fake events |
| AWS Lambda (later) | Deployment, not part of local development | Same handlers |

## Layers
```
services/api/src/
  http/       event and response types, router, Express adapter (no business logic)
  handlers/   parse the request, call a service, format the response
  services/   business logic (ingest rules, queries, prediction runs)
  repo/       Repo interface with in-memory and DynamoDB implementations
```
Handlers only parse, call and format. Logic lives in `services/` so the Express, SAM and
Lambda paths cannot diverge.

## Event shape
Handlers take the API Gateway **HTTP API payload v2** shape (the subset we use) and return
`{ statusCode, headers, body }`:

```ts
interface HttpEvent {
  rawPath: string;
  requestContext: { http: { method: string; path: string } };
  headers: Record<string, string | undefined>;      // lower-cased names
  queryStringParameters?: Record<string, string | undefined>;
  pathParameters?: Record<string, string | undefined>;
  body?: string;
  isBase64Encoded?: boolean;
}
```

## Routes

| Method and path | Handler | Auth | Success | Purpose |
|---|---|---|---|---|
| `POST /readings` | ingestReading | device key (`x-api-key`) | 202 stored, 200 duplicate | Accept one reading |
| `GET /readings?deviceId&from&to&limit` | getReadings | read key (`x-read-key`) when set | 200 | Readings in a window, ascending |
| `GET /readings/latest?deviceId&limit` | getLatestReadings | read key (`x-read-key`) when set | 200 | Newest N readings, ascending |
| `GET /devices/{deviceId}/health` | getDeviceHealth | read key (`x-read-key`) when set | 200 | Stale / ok, last seen |
| `GET /predictions/latest?fieldId` | getLatestPrediction | read key (`x-read-key`) when set | 200, 404 | Tonight's latest prediction |
| `GET /alerts?fieldId&limit` | getAlerts | read key (`x-read-key`) when set | 200 | Alert history, newest first |
| `POST /admin/run-prediction` | runPrediction | admin key (`x-admin-key`) | 200 | Manual prediction run (demo) |
| `GET /health` | liveness | none | 200 | Process is up |

Every GET except `/health` (the routes above, plus `/status`, `/forecast`, `/advisories`,
`/agent/trace/latest` and `/audio/{key}`) needs `x-read-key` when `READ_API_KEY` is set; a missing or wrong key gets
401. Locally the key is optional. The Lambda refuses to start without one, so a deployed API never
has open reads. The dashboard's server sends the key (`PALA_API_READ_KEY`); the browser never sees it.

## Errors
Every error body is `{ "error": string | object }` with these status codes:

| Code | When |
|---|---|
| 400 | Malformed JSON, schema failure (flattened zod errors), bad query parameters, future timestamp |
| 401 | Missing or unknown key, or a key used for another device |
| 404 | Unknown route, or nothing to return (for example no prediction yet) |
| 405 | Known path, wrong method |
| 413 | Body larger than 8 KiB |
| 500 | Unexpected error (logged with context; the response never includes internals) |

Throttling and abuse protection (429) are a deployment-time concern for API Gateway and are
not implemented locally.

## Idempotency, ordering and late data
- Readings are keyed by `deviceId#ts`, so arrival order never matters for storage, and a
  re-sent batch stores nothing twice (200 with `duplicate: true`).
- Queries always return data-time order.
- `lateArrival` marks a reading older than the newest one already seen by more than 10 minutes
  (and, for real sensors, one received more than 10 minutes after its timestamp). See
  DEVICE_HEALTH.md.
- Prediction runs: in live mode a wall-clock timer runs every 30 minutes. In simulated and
  replay modes a run fires each time data time enters a new 30-minute bucket, and a late
  reading requests a re-run at the newest data time. Runs are serialised and coalesced, so an
  80-reading backlog causes one or two runs, not 80. Predictions record an `inputsHash`, so a
  re-run with unchanged inputs can be recognised and does not re-alert.

## Rate, size and cost sanity

Measured on one stored reading item (all attributes as JSON): about **278 bytes**.

| Quantity | Value (one device) |
|---|---|
| Readings per day (one per minute) | 1,440 writes |
| Reading storage per day | about 391 KB |
| Reading storage at steady state (7-day TTL) | about 2.7 MB |
| Prediction runs per night (every 30 min over a ~13.5 h night) | about 27 writes |
| Read traffic | dashboard polling (2-5 s in demo mode, 30 s otherwise) of bounded queries |
| LLM calls per night | only when the risk state changes (designed with the agent; target under five) |

These volumes are tiny for DynamoDB on-demand, Lambda and API Gateway. Prices are not quoted
here from memory: check the current AWS pricing pages and the free tier before deployment.

## Running locally

```bash
# 1. Express dev server with the in-memory repository (no Docker needed)
DEVICE_API_KEYS=sim-farrukhabad:dev-key npm run dev

# 2. Optional: DynamoDB Local
docker network create pala-net
docker run -d --rm --name pala-dynamodb-local --network pala-net -p 8000:8000 \
  amazon/dynamodb-local -jar DynamoDBLocal.jar -inMemory -sharedDb
AWS_ENDPOINT_URL=http://localhost:8000 npm run db:create-table
REPO=ddb AWS_ENDPOINT_URL=http://localhost:8000 DEVICE_API_KEYS=sim-farrukhabad:dev-key npm run dev

# 3. Optional: the whole local AWS stack, API Gateway + Lambda (SAM CLI) on DynamoDB Local
npm run aws:local                      # DynamoDB Local + table + build + sam local start-api on :3002
npm run aws:local:smoke -- --restart   # another terminal: routes, persistence, restart check
npm run aws:local:down                 # stop DynamoDB Local; keeps the data (-- --purge deletes it)
```

`aws:local` needs Docker running and AWS SAM CLI. It uses the dummy credentials `local` for every
AWS client, so no AWS account is touched. DynamoDB Local keeps its data on the Docker volume
`pala-ddb-local`. The smoke test posts six hours of a SIMULATED night through the Lambda, which
runs the prediction + alert cycle itself as data time crosses each 30-minute boundary, then reads
everything back through `GET /readings/latest`, `/predictions/latest` and `/alerts` and straight
from the table. The local stack passes `SecretsSource=parameters` and `Speech=placeholder`, so the
function calls no AWS service but DynamoDB Local.

Verified on 20 December 2026 with SAM CLI 1.175.0, the `nodejs22.x` runtime image and DynamoDB
Local: `sam validate --lint` and `sam build` pass, every check of the smoke test passes, and the
data survives a restart and a removal of the DynamoDB Local container
([evidence](evidence/aws/sam-local-stack.md)). Nothing is deployed.

Notes:
- `sam local` runs the HTTP layer on Flask, which keeps header names in mixed case. The router
  lower-cases header names so `x-api-key` is found under every front end.
- `template.yaml` also describes the table, the schedule and the IAM policies for a later
  deployment. Running it locally deploys nothing.
- The Lambda (`services/api/src/lambda.ts`) builds the same product as `npm run dev`
  (`services/api/src/compose.ts`). Its files sit in the package (`npm run build:lambda` copies
  `data/sites.json`, the models, the advisories and the placeholder tone); clips go to the
  S3 bucket (`AUDIO_BUCKET`), dead letters to the log as error lines, and only the forecast cache
  to `/tmp/pala`. `sam local` uses `AudioStore=tmp` instead, because it has no real S3. An HTTP request waits for any prediction run it started, because Lambda freezes
  the container when the handler returns.
- The schedule sends `{"pala":"run-prediction"}` (`events/scheduled-prediction.json`). It is
  enabled only with `DataMode=live`; a simulated or replayed stack skips the event, because those
  nights run on data time. Try it with
  `sam local invoke ApiFn -e events/scheduled-prediction.json --parameter-overrides DataMode=live ...`.

## Prediction runs
`runPrediction` calls the pure prediction engine (see MODEL.md) for the field's device
(`DEVICE_ID`, by default `pala-dev-1`, `sim-<site>` or `replay-<site>` depending on
`DATA_MODE`), stores the prediction and the confirmed risk state (`STATE#RISK`, reset each
night), and skips the write when the inputs are unchanged.

After each stored run, alerting decides, drafts and delivers. In order:

- the notification policy decides whether to send;
- the advisory agent drafts the message from the cited table;
- the voice note is synthesised;
- the message is delivered.

See [ARCHITECTURE.md](ARCHITECTURE.md) and [FAILURES.md](FAILURES.md).

## Planned
- Deployment of `template.yaml` to AWS (Lambda, API Gateway, DynamoDB, the EventBridge
  schedule). The template is ready; nothing is deployed yet.
