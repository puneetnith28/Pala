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
| `GET /readings?deviceId&from&to&limit` | getReadings | none (local) | 200 | Readings in a window, ascending |
| `GET /readings/latest?deviceId&limit` | getLatestReadings | none (local) | 200 | Newest N readings, ascending |
| `GET /devices/{deviceId}/health` | getDeviceHealth | none (local) | 200 | Stale / ok, last seen |
| `GET /predictions/latest?fieldId` | getLatestPrediction | none (local) | 200, 404 | Tonight's latest prediction |
| `GET /alerts?fieldId&limit` | getAlerts | none (local) | 200 | Alert history, newest first |
| `POST /admin/run-prediction` | runPrediction | admin key (`x-admin-key`) | 200 | Manual prediction run (demo) |
| `GET /health` | liveness | none | 200 | Process is up |

The read endpoints are open on the local machine only. Before deployment they move behind
authentication (see the deployment notes); this is recorded as a known gap, not a feature.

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

## Planned
- `createAlertDraft` (the advisory agent) and alert delivery are added with the agent and
  delivery packages.
