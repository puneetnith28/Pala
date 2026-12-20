# Real AWS runs

Each file records one real run against an AWS service (or, for Telegram, a non-AWS service that carried Polly audio), with the account id, key ids and local
paths left out. A service that has no file here has not run for real yet.

| Date | Service | Record | What it shows |
|---|---|---|---|
| 2026-12-20 | Amazon Polly (Kajal, neural, us-east-1) | [polly-speech-sample.md](polly-speech-sample.md), clip [polly-kajal-watch-2017-01-11.mp3](polly-kajal-watch-2017-01-11.mp3) | A real Hindi voice note for a replayed WATCH night, and Polly audio on every alert of a simulated night served to the dashboard. Telegram was a dry run |
| 2026-12-20 | Telegram Bot API, with Amazon Polly voice notes | [telegram-real-send.md](telegram-real-send.md) | Verified with a real message: a test text and Polly voice note (Bot API ok, message ids 4 and 5), and real alerts through the policy in demo-safe mode on a simulated night |
| 2026-12-20 | The deployed stack, every service, read-only from inside the account | [stack-verification-2026-12-20.md](stack-verification-2026-12-20.md) | Each AWS claim on the landing page checked against the account. All held except CloudWatch: 2 alarms (not 3), no SNS topic, and both alarms fired briefly during testing. Later the same night: a Polly voice test, then a simulated night posted to the deployed API (811 readings accepted, 30 predictions, 5 dry-run alerts with Polly clips in S3), and an alarm email topic. No sensor reading or Telegram send on AWS yet |

## Attempted, did not run

| Date | Service | Record | What it shows |
|---|---|---|---|
| 2026-12-20 | Amazon Bedrock (us-east-1), through the Strands agent | [bedrock-access.md](bedrock-access.md) | First attempt refused by IAM. After an IAM policy was added, model discovery worked (Claude Sonnet 4.6 inference profiles active), but every inference call, including Amazon Nova Lite, failed with `ValidationException: Operation not allowed`. No model output, no tool calls, no evals |

| 2026-12-20 | Deployment (CloudFormation and every service it needs) | [deployment-blocked.md](deployment-blocked.md) | The build machine's identity is denied CloudFormation, IAM, Lambda, API Gateway, DynamoDB, S3, Scheduler, SSM and Logs. Nothing was created |
| 2026-12-20 | Live deployment (API Gateway, Lambda, a Lambda function URL for the dashboard), checked from outside without keys | [deployment-live.md](deployment-live.md) | Deployed by the author by hand. `/health` 200, keyless reads 401, dashboard pages and proxy 200 in simulated mode, dry-run delivery. No reading posted yet; table writes, alerts, S3, SSM beyond the read key and alarms unverified |

## Local emulation (no AWS account)

| Date | Tooling | Record | What it shows |
|---|---|---|---|
| 2026-12-20 | AWS SAM CLI 1.175.0 (`sam local start-api`) and DynamoDB Local | [sam-local-stack.md](sam-local-stack.md) | `sam validate --lint` and `sam build` pass; POST /readings, GET /readings/latest, /predictions/latest and /alerts through the emulated Lambda; data persists in DynamoDB Local across restarts. Nothing deployed |
| 2026-12-20 | AWS SAM CLI 1.175.0 (`sam local start-api`, `sam local invoke`) and DynamoDB Local | [sam-full-product.md](sam-full-product.md) | The template runs the whole product in its Lambda: a fresh SIMULATED night gave 13 predictions and 1 dry-run alert made by the function; the scheduled event runs in live mode and is skipped otherwise; least-privilege IAM and SSM secrets defined. Nothing deployed |
