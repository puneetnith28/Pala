# The live deployment, checked from outside (20 December 2026)

The author deployed Pala to AWS on 20 December 2026, by hand, with help from an AI coding agent
(Antigravity), after the build machine's identity had been refused
([deployment-blocked.md](deployment-blocked.md), kept as history). This file records what could
be checked **from outside, without any key**, at 2026-12-20T10:14Z (15:44 IST) and in a browser
shortly before. Nothing was written to the stack during these checks.

- **Region:** us-east-1.
- **Dashboard:** <https://dz6v52gxcvvzetjfi3ckaow7tm0vsyrs.lambda-url.us-east-1.on.aws/>, a Lambda
  function URL, not Amplify.
- **API:** an API Gateway HTTP API (`execute-api` endpoint). Its address is left out on purpose:
  the dashboard is the public entry point.

## Not recorded

These were not captured during the manual deployment, so they are unknown here. They are not
guesses either way.

- The deploying identity, and whether `PermissionsBoundaryArn` and the `PalaCloudFormationExec`
  service role from [docs/deploy](../../deploy/README.md) were used.
- The exact `sam deploy` parameters (there is no `samconfig.toml` in the repository).
- How the dashboard was packaged into its Lambda.
- What triggered the one prediction that exists. The schedule is disabled in simulated mode, and
  no reading has been posted.

## What answered

`curl` status codes, with no keys sent:

| Request | Status | What it shows |
|---|---|---|
| API `GET /health` | 200 `{"status":"ok"}` | The API Gateway → Lambda path works |
| API `GET /status` | 401 | Reads need the read key |
| API `GET /predictions/latest` | 401 | The same |
| Dashboard `/`, `/why`, `/evidence`, `/demo` | 200 | The Next.js server runs in its Lambda |
| Dashboard `/api/pala/status` | 200 | The dashboard's server holds the read key and adds it |
| Dashboard `/api/pala/predictions/latest` | 200 | The same, for stored data (that the store is the DynamoDB table cannot be seen from outside) |
| Dashboard `/api/pala/readings/latest?deviceId=sim-farrukhabad` | 200, `count: 0` | No reading has ever been posted |
| Dashboard `/api/pala/alerts?limit=5` | 200, `count: 0` | No alert has been made |

The status the deployed API reports through the dashboard:

```json
{"dataMode":"simulated","badge":"SIMULATED","fieldId":"field-1","deviceId":"sim-farrukhabad",
 "thresholds":{"watchC":4,"dangerC":2,"verified":false},
 "deliveryMode":"dry-run","llmProvider":"template","serverTime":"2026-12-20T10:14:16.067Z"}
```

So the stack runs with the safe defaults: simulated data, Telegram in dry run, template drafting.

## In a browser

Chrome, a fresh isolated profile:

- **Tonight page.**
  - Hindi by default, with the SIMULATED badge.
  - The hero reads GREEN with an estimate of 8.4 °C. That is one prediction, run at 09:57Z from the Open-Meteo forecast alone ("from 0 readings", model M3 with 0% weight on the cooling curve).
  - It shows the waiting panel "पहली रीडिंग का इंतज़ार है" (waiting for the first reading).
  - There are no console errors.
- **Why page.** It shows the same estimate, the per-model table and the cited advisories. See the bug below.
- **Evidence page.**
  - There are no console errors.
  - Lighthouse (mobile): accessibility 100, best practices 100, SEO 60. The SEO score is only the deliberate `noindex`; a prototype on simulated data should not be indexed as a frost service.
- **Client bundles.** The 10 JavaScript bundles hold neither the read key nor the API's
  `execute-api` hostname.
- **Response headers.**
  - Present: `x-frame-options: DENY`, `x-content-type-options: nosniff` and `referrer-policy: strict-origin-when-cross-origin`.
  - Not seen: `strict-transport-security` and `content-security-policy`.

## A bug found by these checks, fixed

While its data loaded, the Why page said "No estimate yet tonight." for a moment, then showed the
estimate. The page treated "still loading" the same as "nothing yet".
- **Fix:** it now says "Loading tonight's estimate…" until the API answers. A test covers the three states (`apps/web/test/page-state.test.ts`).
- **Live site:** shipped with the dashboard redeploy of 20 December 2026, 17:21 UTC ([stack-verification-2026-12-20.md](stack-verification-2026-12-20.md#redeployed-the-same-night)).

## Not verified on AWS

No key was used, so these are still unproven on the deployed stack:

- Writing readings to the DynamoDB table, and predictions made from them.
- Alerts, Polly speech into the S3 bucket, and clip playback.
- SSM secret reads beyond the read key that the dashboard evidently has.
- The alarms and the alarm email.
- The schedule. It stays off in simulated mode, by design.

How to post a simulated night to the live stack, which also fills its empty dashboard, is in
[DEPLOYMENT.md](../../DEPLOYMENT.md#fill-the-live-dashboard-with-a-simulated-night).
