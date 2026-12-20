# Local AWS stack: SAM local + DynamoDB Local, verified on 20 December 2026

Recorded on 20 December 2026 between about 10:55 and 11:05 IST, on the author's development
machine. **This is local emulation, not AWS:** nothing was deployed, no AWS account was used, and
every AWS client got the dummy credentials `local`. Telegram delivery was a dry run.

## Tools

| Tool | Version |
|---|---|
| AWS SAM CLI | 1.175.0 (installed today with AWS's Linux installer, into the user's home directory) |
| Docker | 29.1.3 (running) |
| Lambda runtime image | `public.ecr.aws/lambda/nodejs:22-rapid-x86_64` (`nodejs22.x`) |
| DynamoDB Local | `amazon/dynamodb-local:latest`, `-sharedDb`, data on the Docker volume `pala-ddb-local` |

## Template checks

```text
$ sam validate --lint --region us-east-1
template.yaml is a valid SAM Template

$ npm run build:lambda && sam build --region us-east-1
services/api/dist/lambda.cjs  2.1mb
Built Template   : .aws-sam/build/template.yaml
```

## The stack

```bash
npm run aws:local          # DynamoDB Local + table + build + sam local start-api on :3002
npm run aws:local:smoke -- --restart
npm run aws:local:down     # keeps the data volume; add -- --purge to delete it
```

`aws:local` started DynamoDB Local on a Docker network (`pala-local`), created the `pala` table
(`table created` on the first start, `table already exists` after), built the Lambda, and served
the HTTP API with `sam local start-api`. The Lambda container reached DynamoDB Local through the
network (`DdbEndpoint=http://pala-ddb:8000`).

## Smoke test, first run (empty table)

```text
Local AWS stack smoke test: API http://127.0.0.1:3001, DynamoDB Local http://localhost:8000
  ok  GET /health through sam local: 200
Posting 361 SIMULATED readings for the night of 2026-12-19 through the Lambda...
  ok  POST /readings: {"202":361} in 21.7 s
  ok  POST /readings of a reading already stored: 200 duplicate (stored once)
  ok  POST /readings with a wrong device key: 401
Ran the prediction + alert cycle every 30 min of data time up to 2026-12-19T17:51:05.264Z (in-process, dry-run delivery).
Reading back through the Lambda:
  ok  GET /readings/latest: 200, newest reading 2026-12-19T17:51:05.264Z
  ok  GET /predictions/latest: 200, run at 2026-12-19T17:51:05.264Z, risk DANGER, min 1.72 °C
  ok  GET /alerts: 200, 2 alerts: alert/WATCH, escalation/DANGER
  ok  every alert is a dry run (nothing sent to Telegram)
Reading the table directly in DynamoDB Local:
  ok  table pala: 361 reading items (R#) for sim-farrukhabad
  ok  table pala: 11 prediction items (P#) for field-1
  ok  table pala: 2 alert items (A#) for field-1
Restarting DynamoDB Local (docker restart pala-ddb), then reading back again:
  ok  DynamoDB Local container restarted
  ok  GET /readings/latest: 200, newest reading 2026-12-19T17:51:05.264Z
  ok  GET /predictions/latest: 200, run at 2026-12-19T17:51:05.264Z, risk DANGER, min 1.72 °C
  ok  GET /alerts: 200, 2 alerts: alert/WATCH, escalation/DANGER
  ok  every alert is a dry run (nothing sent to Telegram)
  ok  after the restart: still 361 reading items
Smoke test passed.
```

The API then moved to port 3002, so it does not clash with the dashboard (`npm run dev:web`
uses 3001), and the whole cycle was run again: `npm run aws:local`, the smoke test with
`--restart`, then `npm run aws:local:down`. It passed with the same results, except that all 361
readings were answered `200` as duplicates. They were already stored, and none was stored twice.

## Persistence

- **Through the Lambda and straight from the table:** the four routes returned what was posted
  and computed, and a direct DynamoDB query counted the same items (361 readings, 11
  predictions, 2 alerts).
- **Across a restart** of the DynamoDB Local container (`--restart`): everything read back
  unchanged.
- **Across removal of the container:** after `npm run aws:local:down` (container and network
  removed, volume kept) and a fresh `npm run aws:local`, `GET /alerts` still returned the 2 dry-run
  alerts, and `GET /readings/latest` still returned `2026-12-19T17:51:05.264Z`.

## What this does not show

- **No deployment.** No stack, table or function exists in AWS; real IAM, API Gateway throttling
  and Lambda cold starts on AWS are not exercised.
- **Predictions ran outside the Lambda (at the time of this run).** `template.yaml` had no
  scheduled prediction function yet, so the smoke test ran the same prediction + alert code
  in-process against the same DynamoDB Local table. Later the same day the Lambda took over the
  whole product and an EventBridge schedule was added: see
  [sam-full-product.md](sam-full-product.md).
- **Simulated data and dry-run delivery.** The readings are SIMULATED; nothing was sent to
  Telegram; the voice note was the labelled placeholder (no Polly call here).
