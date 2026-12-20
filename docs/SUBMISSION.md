# Submission checklist

The state of the entry at release `v1.0.0` (20 Dec 2026), checked against the event rules.
Open items are marked as open. They are not hidden.

## Rules

| Item | State | Evidence |
|---|---|---|
| Public repository | Done | Public on GitHub since 20 Dec 2026, with release `v1.0.0`. A scan of the full history found no keys, tokens or `.env` files ([SECURITY.md](SECURITY.md)) |
| Commits inside the event window, no rewritten history | Done | The first commit is dated 19 Dec 2026, 10:44 IST. Every commit is a normal commit on `main` |
| New work, credited | Done | Third-party data and libraries are listed in [THIRD_PARTY.md](../THIRD_PARTY.md). Data attribution is in the README and the dashboard footer |
| Writeup: problem, build, where AWS fits, AI tools | Done | [WRITEUP.md](WRITEUP.md). Its figures are checked against [CLAIMS.md](CLAIMS.md) by a test |
| README states what is real, simulated and replayed | Done | The README's "Real, simulated and replayed" table and [PROVENANCE.md](PROVENANCE.md). Every dashboard page carries the badge |
| Demo video (up to 3 min, shows AWS) | Done | Recorded by the author and submitted with the form. Capture-ready states and commands are in [CAPTURE.md](CAPTURE.md) and [DEMO.md](DEMO.md) |
| AWS deployment | Done (simulated mode) | Deployed 20 Dec 2026 by the author, by hand, with help from an AI coding agent (Antigravity): API Gateway + Lambda for the API, and a Lambda function URL for the [dashboard](https://dz6v52gxcvvzetjfi3ckaow7tm0vsyrs.lambda-url.us-east-1.on.aws/). Checked from outside without keys ([evidence](evidence/aws/deployment-live.md)) and from inside the account ([evidence](evidence/aws/stack-verification-2026-12-20.md)): a simulated night gave 811 readings, 30 predictions and 5 alerts voiced by Polly into S3; alarms email the author; Telegram delivery is live and one all-clear from AWS reached the phone. Not yet shown: an alert sent from AWS because readings arrived with delivery live, and a real probe. See [KNOWN_ISSUES.md](../KNOWN_ISSUES.md) |
| Builder Center verification and form | Done | Completed by the author |

## Judging criteria

| Criterion | One-sentence evidence |
|---|---|
| Idea and impact | Uttar Pradesh potato farmers get a field-specific frost estimate and a cited Hindi alert. On 250 held-out nights evaluated against ERA5, its error was 20% lower than the minimum of a forecast issued a day earlier at sunset and 61% lower by the end of the night ([CLAIMS.md](CLAIMS.md)). |
| Built on AWS | The API is API Gateway + Lambda in a SAM template, storage is a DynamoDB single table tested against DynamoDB Local, the alert agent uses the Strands Agents SDK with Bedrock as a provider, and the voice uses Amazon Polly. Polly has run for real from the local API ([evidence](evidence/aws/polly-speech-sample.md)) and on the deployed stack. The stack is deployed and serves the dashboard in simulated mode, with live Telegram delivery ([evidence](evidence/aws/deployment-live.md), [ARCHITECTURE.md](ARCHITECTURE.md)). |
| Design and usability | Pages: a Tonight page in Hindi or English, plus Why and Evidence pages. The provenance badge cannot be dismissed, and every state (waiting, stale, offline) is explained. An empty demo dashboard now links to the demo controls ([UX.md](UX.md)). |
| Execution | 690 tests pass (1 skipped). An end-to-end run covers device to voice note on three nights. Nine injected failures are handled. A simulated week under dashboard polling ran with 0 errors and 0 dead letters ([E2E.md](E2E.md), [FAILURES.md](FAILURES.md), [SOAK.md](SOAK.md)). |
| Demo video | Recorded by the author. A seeded reset gives the same key moments on every take (`npm run demo:seed`) ([DEMO.md](DEMO.md)). |

## Judge's-eye review

- **Done by the author's assistant:**
  - The README's five-command demo was run from a clean shell.
  - The dashboard was read the way a newcomer would see it.
  - One confusing point was found: an empty dashboard said "start the simulator" without saying how. It now links to the demo controls.
- **Not done:** the test with people outside the project. Only a person can run it. The protocol, tasks and an empty results sheet are in [USER_TESTING.md](USER_TESTING.md); no results are recorded yet.
