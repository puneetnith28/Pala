# The whole product in the SAM template, run under sam local on 20 December 2026

`template.yaml` now runs the whole product in its Lambda: ingest, prediction, alert drafting,
speech, delivery and the dashboard routes. It also gains an EventBridge Scheduler schedule,
least-privilege IAM and secrets from SSM. This page records the checks run on 20 December 2026.

**This is local emulation, not AWS.** `sam deploy` was not run. No stack, function, table,
schedule, IAM role or SSM parameter was created in any AWS account. Every AWS client in these
runs used the dummy credentials `local`. The function's speech was the labelled placeholder
(`Speech=placeholder`) and delivery was a dry run, so nothing was sent to Telegram. The readings
are SIMULATED.

## Tools

```
SAM CLI, version 1.175.0
Docker version 29.1.3
Node.js 22.23.3 (bundle target node22, runtime image nodejs22.x)
```

## Template checks

```
$ sam validate --lint --region us-east-1
<repo>/template.yaml is a valid SAM Template

$ npm run build:lambda && sam build --region us-east-1
  services/api/dist/lambda.cjs      6.6mb
Build Succeeded
Built Artifacts  : .aws-sam/build
Built Template   : .aws-sam/build/template.yaml
```

`npm run build:lambda` copies `data/sites.json`, `models/{b0,m1,m3}.json`, the advisory table
and the placeholder tone next to the bundle. The function writes only under `/tmp/pala`.

`services/api/test/template.test.ts` (16 tests) checks what the linter cannot:
- the defaults: `DataMode=simulated`, `DeliveryMode=dry-run`, `LlmProvider=template`,
  `SecretsSource=ssm`;
- the schedule wiring;
- that no IAM action is a wildcard;
- that the DynamoDB actions are exactly the commands `dynamo-repo.ts` sends;
- that the Bedrock resources match the model id pinned in `packages/agent/src/agent.ts`;
- that secret parameters are NoEcho, empty by default and absent from the outputs.

## Fresh night through the Lambda (empty table)

A throwaway in-memory DynamoDB Local (container `pala-ddb-fresh`, no volume, removed afterwards)
and `sam local start-api` on port 3003 with
`SecretsSource=parameters Speech=placeholder DeviceApiKeys=sim-farrukhabad:local-sam-device-key`
(a local-only key):

```
$ PALA_LOCAL_API_URL=http://127.0.0.1:3003 PALA_LOCAL_DDB_URL=http://localhost:8001 npm run aws:local:smoke
Local AWS stack smoke test: API http://127.0.0.1:3003, DynamoDB Local http://localhost:8001
  ok  GET /health through sam local: 200
Posting 361 SIMULATED readings for the night of 2026-12-19 through the Lambda...
  ok  POST /readings: {"202":361} in 11.6 s
  ok  POST /readings of a reading already stored: 200 duplicate (stored once)
  ok  POST /readings with a wrong device key: 401
Reading back through the Lambda:
  ok  GET /readings/latest: 200, newest reading 2026-12-19T17:51:05.264Z
  ok  GET /predictions/latest: 200, run at 2026-12-19T17:30:05.264Z, risk WATCH, min 2.14 °C
  ok  GET /alerts: 200, 1 alerts: alert/WATCH
  ok  every alert is a dry run (nothing sent to Telegram)
Reading the table directly in DynamoDB Local (the night 2026-12-19T11:51:05.264Z → 2026-12-19T17:51:05.264Z):
  ok  table pala: 361 reading items (R#) for sim-farrukhabad this night
  ok  table pala: 13 prediction items (P#) this night, one per 30-minute bucket (13), made by the Lambda
  ok  table pala: 1 alert items (A#) this night
Smoke test passed.
```

Earlier smoke runs made the prediction runs in-process. Here the Lambda made them itself, as each
reading crossed into a new 30-minute bucket of data time.

## The scheduled event

`sam local invoke` with `events/scheduled-prediction.json` (`{"pala":"run-prediction"}`, the
schedule's Input), against the same throwaway table. Log lines are trimmed; nothing is removed
from them.

```
$ sam local invoke ApiFn -e events/scheduled-prediction.json --parameter-overrides "... DataMode=live ..."
{"level":"info","component":"lambda","msg":"lambda ready","dataMode":"live","deliveryMode":"dry-run","llmProvider":"template","filledFromParameterStore":0}
{"level":"info","component":"lambda","msg":"prediction stored","fieldId":"field-1","nowTs":"2026-12-20T06:27:38.966Z","reason":"interval","predictedMinC":9.22,"risk":"GREEN","confirmedRisk":"UNKNOWN","modelId":"M3",...}
{"level":"info","component":"lambda","msg":"alert processed","fieldId":"field-1","kind":"all-clear","severity":"GREEN","delivery":"dry-run","source":"all-clear"}
REPORT ... Duration: 1401.76 ms
{"status": "ran"}

$ sam local invoke ApiFn -e events/scheduled-prediction.json --parameter-overrides "... DataMode=simulated ..."
{"level":"info","component":"lambda","msg":"lambda ready","dataMode":"simulated","deliveryMode":"dry-run","llmProvider":"template","filledFromParameterStore":0}
{"level":"warn","component":"lambda","msg":"scheduled prediction skipped: not in live sensor mode"}
{"status": "skipped", "reason": "not in live sensor mode"}
```

**Live mode.** The run made one wall-clock prediction, at midday, for the coming night: no probe
readings yet, so the estimate comes from the live Open-Meteo forecast. The all-clear is for the
simulated 19 December night that the fresh smoke test had just stored in the same throwaway
table, so the live and simulated data met only because this test shared a table.

**Simulated mode.** The event is skipped. In the template the schedule is enabled only with
`DataMode=live`.

## Bugs found and fixed by these runs

- **A daytime live run failed in DynamoDB.** The prediction asks for readings from tonight's
  sunset, still in the future, up to now. DynamoDB rejects a `BETWEEN` whose lower bound is the
  greater (`ValidationException`), while the in-memory store returned nothing. The DynamoDB repo
  now answers an empty window itself; a repo contract test covers it. It passes against
  DynamoDB Local with `PALA_TEST_DDB_ENDPOINT`.
- **The failed run was reported as `{"status":"ran"}`.** A scheduled run that fails now fails the
  invocation.
- **`sam local` blanks unresolved `Fn::If` environment values.** This is in its source
  (`samcli/local/lambdafn/env_vars.py`, `_stringify_value`). The environment now uses only plain
  `!Ref`s, and a test enforces it.
- **`sam local` resolves `!Ref PalaTable` to the logical id**, so `DDB_TABLE` is the literal
  table name.
- **`AWS_ENDPOINT_URL` would apply to every AWS SDK client.** Polly and SSM calls would have gone
  to DynamoDB Local. The function now gets `PALA_DDB_ENDPOINT`, which reaches only the table
  client.
- **Polly with the dummy `local` credentials failed after about 15 s per alert.** The local
  stack now passes `Speech=placeholder`.

## The kept volume

The default `npm run aws:local` + `npm run aws:local:smoke` against the kept `pala-ddb-local`
volume also passes. It posts the 19 December night again: the readings are duplicates and start
no new runs, so the night's predictions were stored by an earlier smoke run. During this work a
smoke run for an earlier night (17 December) was posted to that volume and stopped. It left
about 30 dry-run WATCH test alerts there: posting a night older than one already stored makes
each run look like a new night, because history is read newest first. The volume was not purged.

## What this does not show

- **No deployment.** Real IAM evaluation, the EventBridge schedule firing, SSM reads, API Gateway
  throttling and cold starts on AWS are all untested.
- **Bedrock.** The `BedrockInvokePolicy` follows AWS's three-statement policy for a global
  inference profile, but Bedrock inference is refused for this account
  ([bedrock-access.md](bedrock-access.md)), so no model has run anywhere.
- **Polly inside the function.** The function did not call Polly here (`Speech=placeholder`).
  Polly has run for real only from the local server ([polly-speech-sample.md](polly-speech-sample.md)).
- **Audio storage.** The function caches clips under `/tmp/pala/audio`, separately in each
  container ([KNOWN_ISSUES.md](../../../KNOWN_ISSUES.md)).


## Re-run with the production hardening (20 December 2026)

After the read key, alert claims, S3 audio switch and CloudWatch dead letters were added, the same
stack was run again with `npm run aws:local` (now `AudioStore=tmp`, `ReadApiKey` set) and
`npm run aws:local:smoke`. Before the smoke, `GET /status` answered 401 without `x-read-key`
and 200 with it. Smoke output:

```text
Local AWS stack smoke test: API http://127.0.0.1:3002, DynamoDB Local http://localhost:8000
  ok  GET /health through sam local: 200
Posting 361 SIMULATED readings for the night of 2026-12-20 through the Lambda...
  ok  POST /readings: {"200":361} in 13.8 s
  ok  POST /readings of a reading already stored: 200 duplicate (stored once)
  ok  POST /readings with a wrong device key: 401
Reading back through the Lambda:
  ok  GET /readings/latest: 200, newest reading 2026-12-20T17:51:32.784Z
  ok  GET /predictions/latest: 200, run at 2026-12-20T17:30:32.784Z, risk WATCH, min 2.14 °C
  ok  GET /alerts: 200, 20 alerts: alert/WATCH, alert/WATCH, alert/WATCH, alert/WATCH, alert/WATCH, alert/WATCH, alert/WATCH, alert/WATCH, alert/WATCH, alert/WATCH, alert/WATCH, alert/WATCH, alert/WATCH, alert/WATCH, alert/WATCH, alert/WATCH, alert/WATCH, escalation/DANGER, all-clear/GREEN, alert/WATCH
  ok  every alert is a dry run (nothing sent to Telegram)
Reading the table directly in DynamoDB Local (the night 2026-12-20T11:51:32.784Z → 2026-12-20T17:51:32.784Z):
  ok  table pala: 361 reading items (R#) for sim-farrukhabad this night
  ok  table pala: 13 prediction items (P#) this night (stored by an earlier run; duplicates start no new runs)
  ok  table pala: 2 alert items (A#) this night
Smoke test passed.
```

After the first smoke run with claims (earlier the same day), the table held one `CLAIM#` item
per alert sent (checked with `aws dynamodb scan` against DynamoDB Local): the all-clear closing the previous night and tonight's WATCH alert.
This is DynamoDB Local under `sam local`, not AWS.
