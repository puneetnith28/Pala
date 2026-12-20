# Deploying Pala to AWS

**Status (20 December 2026): deployed, in simulated mode.** The author deployed the stack by hand
on 20 December, with help from an AI coding agent (Antigravity), in us-east-1. The dashboard runs
in a Lambda function URL in front of the API Gateway API. Checked from outside without keys:
`/health` answers, reads without the key are refused, and the dashboard shows the stack's
status (simulated data, Telegram in dry run, template drafting)
([evidence](evidence/aws/deployment-live.md)).

Not recorded:
- the deploying identity;
- whether the permissions boundary and the `PalaCloudFormationExec` role below were used;
- the exact parameters.

No reading has been posted to the live stack yet, so its dashboard waits for a first reading. See
[Fill the live dashboard](#fill-the-live-dashboard-with-a-simulated-night).

Before that, the build machine's own identity had been refused
([evidence](evidence/aws/deployment-blocked.md)). That record is kept as history.

## What gets created

One CloudFormation stack from `template.yaml`, named `pala-prod` here. The deployer policy
expects the name to start with `pala-`.

| Resource | Purpose | Kept when the stack is deleted? |
|---|---|---|
| HTTP API (API Gateway) | The HTTPS front door. Throttled at burst 20 and 10 requests per second. The access log records no headers, query strings or bodies, but it does record client IP addresses (personal data, kept 30 days) | No |
| Lambda `pala-prod-api` (Node 22, 512 MB, 30 s) | The whole product: ingest, prediction, alerting, Polly, delivery and the read routes | No |
| DynamoDB table `pala` | Readings (7-day TTL), predictions, alerts, risk state and alert claims (3-day TTL). On-demand, with point-in-time recovery, encrypted at rest with DynamoDB's default AWS-owned key | **Yes** (`DeletionPolicy: Retain`) |
| S3 bucket `pala-prod-audiobucket-…` | Voice clips for the dashboard player. Private, SSE-S3, TLS only; clips expire after 30 days | **Yes** |
| EventBridge Scheduler `pala-prod-prediction` | A prediction every 30 min. **Enabled only with `DataMode=live`** | No |
| Log groups `/aws/lambda/pala-prod-api` and `/aws/apigateway/pala-prod-access` | 30-day retention | No |
| Metric filters and 3 alarms | Error log lines, Lambda errors, and a scheduled-run heartbeat (live only) | No |
| SNS topic (only with `AlarmEmail`) | Alarm email | No |

The table name `pala` is fixed. If the account and region already hold a table with that name,
stack creation fails and changes nothing. It never takes over an existing table.

Because the table is retained, **a failed first deploy leaves the new, empty `pala` table
behind**, and the next deploy then fails on its name. Check that it is empty
(`aws dynamodb scan --table-name pala --select COUNT`), delete it by hand, then deploy again.
Nothing automated deletes it.

## Production readiness: what the code does now

| Concern | Status | Where |
|---|---|---|
| Read routes were public | **Fixed for the API.** Every GET except `/health` needs `x-read-key`, and the Lambda refuses to start without a `READ_API_KEY` of at least 16 characters. The dashboard's server adds the key, so it never reaches the browser. **The dashboard itself stays public:** anyone who can open its URL sees what it shows (status, alerts, clips, agent trace). Put access control in front of the dashboard host if that data must be private | `services/api/src/app.ts`, `lambda.ts`, `apps/web/src/app/api/pala/[...path]/route.ts` |
| Secrets | Stored as SSM SecureString parameters under `/pala/`. The function's role reads them at cold start, with `ssm:GetParameters` on that path only | `template.yaml`, `services/api/src/secrets.ts` |
| Least-privilege IAM | DynamoDB: 5 item actions on the table (`DeleteItem` only gives back an alert claim). S3: get and put on `audio/*`, and list on the bucket. Polly: `SynthesizeSpeech` in one region. SSM: the prefix only. Bedrock: only when chosen. A test checks that no action is a wildcard | `services/api/test/template.test.ts` |
| Persistent store | `REPO: ddb` is fixed in the template, so the Lambda never uses the memory store | `template.yaml` |
| Duplicate alerts from overlapping runs | **Fixed.** Each alert first takes a "claim": a conditional DynamoDB write keyed by night, message kind, level and 10-minute window. Only the run that wins the claim drafts and sends. If drafting, sending or recording throws, the claim is given back, so the next run can send. If the Lambda is killed mid-send (a timeout), the claim stays, and the alert waits for the next run in a new window: up to 30 minutes late, not lost. Tested with two concurrent runs, a failed write, and against DynamoDB Local | `services/api/src/services/alerting.ts`, `repo/dynamo-repo.ts` |
| Ephemeral files | **Fixed.** Clips go to S3 and dead letters to CloudWatch as error log lines. `/tmp` holds only the forecast cache, which is safe to lose | `services/api/src/lambda.ts` |
| Failures reported as success | A failed prediction run fails the invocation, which the Lambda `Errors` alarm counts. A failure in alerting does not fail the invocation (the prediction is kept), but it is logged as an error, which `ErrorLogAlarm` counts. Failed sends are stored as `failed`, with a status per channel | `runtime.ts`, `alerting.ts` |
| CORS | Only localhost origins get CORS headers. The hosted dashboard calls the API from its server, so no browser on another site can read the API | `services/api/src/http/responses.ts` |
| Simulated, replay and real data | Every response, and the dashboard, carries the data-mode badge | [PROVENANCE.md](PROVENANCE.md) |

## Step 1: admin-only preflight

Before creating any IAM resources, an AWS administrator must verify:

1. **No existing `pala` table or `pala-prod` stack** in the target region (`aws dynamodb describe-table --table-name pala` and `aws cloudformation describe-stacks --stack-name pala-prod` both return not-found).
2. **No conflicting IAM roles or policies** named `PalaWorkloadBoundary`, `PalaCloudFormationExec`, `PalaDeploy`, `PalaOperateReadOnly`, or `pala-deployer`.
3. **Access Analyzer policy validation** (run by the admin against each policy in [docs/deploy/](deploy/README.md) after substituting `ACCOUNT_ID` and `REGION` in a temporary copy outside the repository):

```bash
for f in PalaWorkloadBoundary.policy.json PalaCloudFormationExec.policy.json PalaDeploy.policy.json PalaOperateReadOnly.policy.json; do
  aws accessanalyzer validate-policy --policy-type IDENTITY_POLICY --policy-document "file:///tmp/pala-iam/$f"
done
```

## Step 2: IAM resource creation (admin-only)

Create the six IAM resources from [docs/deploy/](deploy/README.md) using temporary copies with `ACCOUNT_ID` and `REGION` filled in:

1. **Permissions boundary policy:** `PalaWorkloadBoundary` from `PalaWorkloadBoundary.policy.json`.
2. **CloudFormation execution role:** `PalaCloudFormationExec` with `PalaCloudFormationExec.trust.json` and `PalaCloudFormationExec.policy.json`.
3. **Deployer session role (MFA-gated):** `PalaDeploySession` with `PalaDeploySession.trust.json` and `PalaDeploy.policy.json`.
4. **Read-only operations policy:** `PalaOperateReadOnly` from `PalaOperateReadOnly.policy.json` (for day-to-day inspection without deploy rights).
5. **Deployer user:** `pala-deployer` with no standing permissions except `sts:AssumeRole` on `PalaDeploySession` (enforced by MFA).

## Step 3: safe CLI profile configuration & MFA-gated deployment session

Configure a dedicated AWS CLI profile (`pala-deploy`) that assumes `PalaDeploySession` with MFA, leaving `default` untouched:

```ini
# ~/.aws/config
[profile pala-deploy]
role_arn = arn:aws:iam::ACCOUNT_ID:role/PalaDeploySession
source_profile = pala-deployer-base
mfa_serial = arn:aws:iam::ACCOUNT_ID:mfa/pala-deployer
region = REGION
```

Verify the session is MFA-authenticated before running any commands:

```bash
export AWS_PROFILE=pala-deploy AWS_REGION=REGION
aws sts get-caller-identity
```

## Step 4: store the secrets in SSM

Generate a read key, then store each secret. These commands keep values out of shell history and
command-line arguments:

```bash
export AWS_PROFILE=pala-deploy AWS_REGION=us-east-1
put() { printf '%s' "$2" | aws ssm put-parameter --name "/pala/$1" --type SecureString --value file:///dev/stdin --overwrite >/dev/null && echo "stored /pala/$1"; }
put read-api-key "$(openssl rand -hex 24)"
read -rsp 'admin key (16+ chars): ' v; echo; put admin-api-key "$v"
read -rsp 'device keys (deviceId:key,...): ' v; echo; put device-api-keys "$v"
unset v
# Only for DeliveryMode=live, which needs separate approval: telegram-bot-token, telegram-chat-id.
```

The dashboard host also needs the read key. Read it back once and paste it into the host's secret
settings:

```bash
aws ssm get-parameter --name /pala/read-api-key --with-decryption --query Parameter.Value --output text
```

## Step 5: deploy

```bash
npm ci && npm run build:lambda && sam build
sam deploy \
  --stack-name pala-prod \
  --role-arn arn:aws:iam::ACCOUNT_ID:role/PalaCloudFormationExec \
  --s3-bucket pala-deploy-artifacts-ACCOUNT_ID-REGION \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides \
    DataMode=simulated \
    DeliveryMode=dry-run \
    LlmProvider=template \
    PermissionsBoundaryArn=arn:aws:iam::ACCOUNT_ID:policy/PalaWorkloadBoundary
```

These are the safe defaults: no schedule, no Telegram sends, and the template drafter.

- **Alarm email:** add `AlarmEmail=you@example.com`, then confirm the SNS email that follows.
- **Live data:** `DataMode=live` enables the schedule. Use it only once a real probe is posting,
  because readings posted in live mode are badged **LIVE SENSOR** on the dashboard.

## Step 6: post-deployment permission deactivation

Immediately after deployment succeeds:

1. Clear the temporary STS session credentials (`unset AWS_PROFILE AWS_REGION` and remove cached CLI credentials in `~/.aws/cli/cache/`).
2. Deactivate the `pala-deployer` access key (`aws iam update-access-key --user-name pala-deployer --access-key-id <KEY_ID> --status Inactive`) until the next deployment.
3. Use `PalaOperateReadOnly` for day-to-day log, CloudFormation, and DynamoDB inspection.

## Step 7: rollback instructions

- **Code or config regression:** redeploy the previous known-good git commit with `sam deploy` using the same `--role-arn`, `--s3-bucket`, and `PermissionsBoundaryArn` parameters.
- **Full stack removal:** `sam delete --stack-name pala-prod` removes the API, Lambda, Scheduler, log groups, and alarms. The `pala` DynamoDB table (`DeletionPolicy: Retain`) and S3 audio bucket are preserved and must be inspected and deleted manually if full teardown is intended.

**Replaying a night on the deployed table.** Alert claims are keyed by the night's data time and
kept for 3 days. Re-running the same simulated or replayed night against the deployed table within
3 days therefore sends no alerts the second time (each is refused as a duplicate). Use a new night.

**Test data.** Verification posts a few readings. A `simulated` stack badges them SIMULATED,
which is accurate. A `live` stack would badge any test reading LIVE SENSOR. So verify on
`simulated` first, then switch to `live`, which is a one-parameter change.

## Step 4: verify (each check needs real AWS output)

Set `API` to the stack's `ApiUrl` output and `RK` to the read key.

| # | Check | Command or method | Proves |
|---|---|---|---|
| 1 | The stack is complete | `aws cloudformation describe-stacks --stack-name pala-prod --query 'Stacks[0].StackStatus'` | The resources exist |
| 2 | HTTPS health | `curl -s $API/health` | API Gateway reaches the Lambda |
| 3 | Direct API reads need the key | `curl -o /dev/null -w '%{http_code}' $API/status` returns 401; with `-H "x-read-key: $RK"` it returns 200 | Reads are authenticated |
| 4 | SSM through IAM | The cold-start log line `lambda ready` shows `filledFromParameterStore` of 3 or more | The secrets path works |
| 5 | Ingest | `curl -X POST $API/readings -H 'x-api-key: <device key>' -H 'content-type: application/json' -d @reading.json` returns 202 | Writes work |
| 6 | Real DynamoDB | `aws dynamodb query --table-name pala --key-condition-expression 'PK = :p' --expression-attribute-values '{":p":{"S":"DEV#<deviceId>"}}'` shows the reading | Data persists |
| 7 | Alert and claim | After a warned simulated night, the field has `A#` and `CLAIM#` items | De-duplication works on AWS |
| 8 | Polly from the Lambda | The alert's `voice` is `Kajal` and `placeholderAudio` is false | The Polly IAM statement works |
| 9 | S3 clip | `curl -H "x-read-key: $RK" $API/audio/<audioRef>.mp3` returns 200 `audio/mpeg`, and the object is in the bucket | Audio is durable |
| 10 | Dry run | Every alert has `delivery: dry-run` | Nothing was sent to Telegram |
| 11 | Schedule (live only) | `aws scheduler get-schedule --name pala-prod-prediction` shows ENABLED. The log has `scheduled prediction ran` lines about 30 min apart, **with no manual invoke** | The scheduler itself runs |
| 12 | Alarms | `aws cloudwatch describe-alarms --query "MetricAlarms[?starts_with(AlarmName, 'pala-prod')].[AlarmName,StateValue]"` lists 3 alarms (2 when not live) | Monitoring is in place |
| 13 | No secrets in logs | Search the function log for the first characters of each secret value. It finds nothing | Redaction works |
| 14 | Dashboard | The hosted URL shows data from `$API`, and the browser's network tab shows no `x-read-key` | No secrets on the client side |
| 15 | Bedrock | Not tried: inference is refused for this account ([evidence](evidence/aws/bedrock-access.md)), so the template drafter stays | The AI status is reported accurately |

## Dashboard hosting

The dashboard is a Next.js 16 server app. Its proxy and demo routes need a server, so static S3
hosting is not enough. The live deployment runs it in a **Lambda function URL** (`pala-prod-web`,
nodejs22.x, x86_64, handler `run.sh`, the Lambda Web Adapter layer `LambdaAdapterLayerX86:24`,
auth NONE, buffered). Amplify Hosting was not used, and its Next.js 16 support was not checked.

To redeploy it (as done on 20 December 2026), build, assemble the standalone output and replace
only the code. Environment variables, the layer and the URL stay as they are:

```bash
npm run build:web
B=$(mktemp -d)
cp -a apps/web/.next/standalone/. "$B"/
cp -a apps/web/.next/static "$B"/apps/web/.next/static
cp -a apps/web/public "$B"/apps/web/public
printf '#!/bin/sh\nexec node apps/web/server.js\n' > "$B"/run.sh && chmod 755 "$B"/run.sh
(cd "$B" && zip -qr ../web.zip .)
aws lambda update-function-code --function-name pala-prod-web --zip-file "fileb://$B/../web.zip"
aws lambda wait function-updated --function-name pala-prod-web
```

Then check that `/`, `/tonight`, `/assets/css/site.css` and `/api/pala/status` answer 200.

The same server also serves the landing page. `/` is rewritten to `apps/web/public/landing.html`
(see `apps/web/next.config.ts`), and the dashboard's Tonight view is at `/tonight`. A standalone
build does not copy `public/` on its own, so ship `apps/web/public/` next to the server along with
`.next/static`, or `/` and the landing page's images will 404.

On any host, set the server-only variables:
- `PALA_API_URL=$API`;
- `PALA_API_READ_KEY=<read key>`;
- `DEMO_ACCESS_KEY` and `ADMIN_API_KEY`, if you want the demo controls.

## Fill the live dashboard with a simulated night

A new stack has no readings, so the Tonight page shows "waiting for the first reading". The demo
controls (`/demo`, `npm run demo:seed`) play a night in the background after answering. A Lambda
freezes between requests, so that path is **not expected to work on the deployed stack**.

Posting readings works in a Lambda: each reading that crosses into a new 30-minute bucket of
data time runs a prediction, and alerts follow. This was shown under `sam local`
([evidence](evidence/aws/sam-full-product.md)), and on the live stack on 20 December 2026
([evidence](evidence/aws/stack-verification-2026-12-20.md#a-simulated-night-on-the-deployed-stack)).

From a machine whose `.env` has the **deployed** device key for `sim-farrukhabad` in
`DEVICE_API_KEYS` (the value in `/pala/device-api-keys`). A new key added to that parameter only
reaches warm Lambda containers after they restart, so readings are refused with 401 until then:

```bash
# Tonight's scripted frost night (badged SIMULATED), from today's sunset (about 17:21 IST).
npm run sim -- --scenario calm-clear-frost --speed max \
  --start 2026-12-20T11:51:00Z --device sim-farrukhabad --url "$API/readings"
```

- **Future timestamps:** simulated readings may carry them; only sensor readings are clock-checked. The whole night therefore lands at once, and the dashboard shows it as tonight.
- **Cost:** each alert calls Polly, unless the stack runs with `Speech=placeholder`.
- **Telegram:** nothing is sent while `DeliveryMode=dry-run`.
- **Clearing the data:** these readings stay in the table (7-day TTL). Do not switch the same field to `DataMode=live` while they are there.

## Operations

### Telegram delivery

The stack runs with `DeliveryMode=live` since 20 December 2026. Every command on this page that
passes `DeliveryMode=dry-run` switches real sends off again; pass `DeliveryMode=live` to keep them.
While `DataMode` is simulated, demo-safe mode lets only first alerts, escalations and all-clears
through, at most `DEMO_LIVE_SENDS_PER_HOUR` (default 3) an hour. That count is kept in each Lambda
container's memory, so a new container starts a fresh count.

### Disable the schedule (stop all wall-clock runs)

Redeploy with `DataMode=simulated`. The schedule stays defined but is set to DISABLED, and the
template stays in charge:

```bash
sam deploy --stack-name pala-prod --resolve-s3 --capabilities CAPABILITY_IAM --parameter-overrides DataMode=simulated DeliveryMode=dry-run LlmProvider=template
aws scheduler get-schedule --name pala-prod-prediction --query State   # DISABLED
```

Use this instead of editing the schedule in the console: the next deploy would undo a console
change.

### Roll back

- **A failed update** rolls back by itself. `aws cloudformation describe-stack-events --stack-name pala-prod` shows why it failed.
- **An earlier version:** check out that commit, run `npm run build:lambda && sam build`, then
  run the same `sam deploy`.
- **Deleting the stack keeps the table and the audio bucket** (`Retain`). A re-deploy after a
  delete then fails on the existing table name. Import the table, or delete it deliberately, by
  hand. Nothing in this repository deletes the table.
- **Point-in-time recovery** restores the table to any second in the last 35 days, into a new
  table:
  `aws dynamodb restore-table-to-point-in-time --source-table-name pala --target-table-name pala-restore --use-latest-restorable-time`.

### What happens when a scheduled run fails

- The invocation fails and its error is logged, so `FunctionErrorAlarm` and `ErrorLogAlarm` fire.
- The schedule does not retry (`MaximumRetryAttempts: 0`), because a retry would duplicate the
  next run.
- The next run, 30 minutes later, starts fresh and re-sends the newest failed alert of the night.
- If runs stop altogether, the heartbeat alarm fires within an hour.
- The heartbeat counts scheduled runs that finished without throwing, including a run that found
  nothing new to store. It shows that the schedule fires and the run completes; it does not show
  that an alert was sent.
- Right after a live deploy, the heartbeat alarm shows ALARM until the first scheduled run (no
  data counts as missing runs).

### Monitoring commands

```bash
sam logs --stack-name pala-prod --name ApiFn --tail
aws logs filter-log-events --log-group-name /aws/lambda/pala-prod-api --filter-pattern '{ $.level = "error" }'
aws logs filter-log-events --log-group-name /aws/lambda/pala-prod-api --filter-pattern '"delivery dead letter"'
aws logs filter-log-events --log-group-name /aws/lambda/pala-prod-api --filter-pattern '"scheduled prediction ran"'
aws scheduler get-schedule --name pala-prod-prediction --query State
```

## Monthly cost estimate (one field, us-east-1, no free tier assumed)

Assumptions:

- One probe posts once a minute: 43,800 requests a month.
- The schedule runs every 30 min, all month: 1,488 runs.
- One dashboard is open 2 hours a day, polling about 4 routes every 30 s: about 29,000 requests.
- That makes about 75,000 Lambda invocations, averaging 0.5 s at 512 MB.
- About 180 voice alerts of 300 characters each.
- About 0.1 GB of logs.

Prices come from the AWS pricing pages, read on 20 December 2026. Prices marked † were taken
from a worked example on the page rather than its rate table, so check them before relying on
them.

| Service | Price used | Estimate |
|---|---|---|
| API Gateway HTTP API | $1.00 per million requests † | $0.08 |
| Lambda | $0.20 per million requests †; $0.0000166667 per GB-second | $0.33 |
| DynamoDB on-demand | $0.625 per million writes †, $0.125 per million reads †, $0.25 per GB-month †, PITR $0.20 per GB-month † | about $0.20 |
| Polly neural | $16.00 per million characters | about $0.86 |
| CloudWatch | Logs $0.50 per GB ingested †; 2 custom metrics at $0.30 †; 3 alarms at $0.10 † | about $1.00 |
| EventBridge Scheduler | $1.00 per million invocations † | under $0.01 |
| S3 (clips) | Price not confirmed from the page; a few MB of clips | under $0.05 |
| SSM Standard parameters, KMS key `aws/ssm` | Not checked; expected to be negligible at this volume | about $0 |
| **Backend total** | | **about $2.50 a month** |
| Dashboard hosting | Amplify plans cost $0, $20 or $45 a month, with compute overage at $0.016 per GB-hour; per-request prices not confirmed | $0 to $20 or more |

There is no NAT gateway, RDS or EC2. The largest cost risk is abuse of the public API. The
throttle caps it at 10 requests per second: at most about 26 million requests a month, which
would cost about $26 in API Gateway and about $16 in Lambda (requests plus 0.05 s each at 512 MB).
