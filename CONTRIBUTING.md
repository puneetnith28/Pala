# Contributing to Pala

Thank you for helping. Pala warns potato farmers in Uttar Pradesh about frost, in Hindi, hours
before dawn. A farmer may get up in the cold and irrigate a field because of a message this code
sent. So the bar here is not only "does it work" but also "is it true, and is it safe to act on".

This guide explains how to set up, what the project expects, and how to get a change merged.
By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Contents

- [Ways to contribute](#ways-to-contribute)
- [Before you start](#before-you-start)
- [Set up](#set-up)
- [Where things live](#where-things-live)
- [Everyday commands](#everyday-commands)
- [The rules that matter most](#the-rules-that-matter-most)
- [Writing code](#writing-code)
- [Testing](#testing)
- [Docs and evidence](#docs-and-evidence)
- [Area guides](#area-guides)
- [Security and secrets](#security-and-secrets)
- [Commits](#commits)
- [Pull requests](#pull-requests)
- [Licence](#licence)
- [Getting help](#getting-help)

## Ways to contribute

You do not have to write TypeScript to help. Some of the most valuable contributions are not code.

| Contribution | Who it suits | Start here |
|---|---|---|
| **Native Hindi review.** Read every Hindi line aloud, then approve or correct it | Native Hindi speakers, ideally from rural UP | [docs/HINDI_REVIEW.md](docs/HINDI_REVIEW.md) |
| **Agronomy review.** Check the WATCH 4 °C and DANGER 2 °C thresholds and the advisory table against ICAR or a state agricultural university | Agronomists, KVK staff, agriculture students | [docs/THRESHOLDS.md](docs/THRESHOLDS.md), `packages/agent/data/advisories.json` |
| **Hardware and field tests.** Build the probe and shield, run a real night, calibrate | Makers, ESP32 users, anyone near a potato field | [docs/HARDWARE.md](docs/HARDWARE.md), [docs/CALIBRATION.md](docs/CALIBRATION.md) |
| **User testing.** Run the five-person protocol and record honest results | Anyone who can sit with farmers or first-time users | [docs/USER_TESTING.md](docs/USER_TESTING.md) |
| **Code.** Engine, API, delivery, dashboard, AWS | TypeScript and Node.js developers | [Where things live](#where-things-live) |
| **Docs.** Fix something unclear, wrong or out of date | Everyone | [docs/](docs) |
| **Bug reports** | Everyone | [Issues](https://github.com/puneetnith28/Pala/issues) |

Open items and known gaps are listed in [KNOWN_ISSUES.md](KNOWN_ISSUES.md). That is a good place
to find work.

## Before you start

- **For a small fix** (a typo, an obvious bug, a missing test), just open a pull request.
- **For anything larger**, open an issue first and describe what you plan. That covers:
  - a new feature;
  - a change to the model, the thresholds, the advisory table or the alert policy;
  - a new dependency;
  - a change to `template.yaml`.

  A short discussion saves you from building something that cannot be merged.
- **Read the relevant design notes first.** [docs/SPEC.md](docs/SPEC.md) sets out the scope and
  the non-goals. [docs/DECISIONS.md](docs/DECISIONS.md) records why things are the way they are.
- **Hindi.** Never contribute machine-translated Hindi as final copy. Draft it if you like, and
  mark it as pending review.

### Reporting a bug

A good bug report includes:
- what you did: the exact commands, the data mode (`simulated`, `replay` or `live`) and the
  scenario or night;
- what you expected, and what happened instead, with the log lines;
- your OS, Node.js version (`node -v`) and the commit (`git rev-parse --short HEAD`);
- the output of `npm run doctor`, which reports what is configured without printing secret
  values.

**Remove keys, tokens, chat ids and account ids from anything you paste.**

## Set up

You need:
- git;
- Node.js 20 or newer with npm (tested on 22 and 20).

The optional tools each have a fallback:

| Tool | Used for | Without it |
|---|---|---|
| Docker | DynamoDB Local and `sam local` | The in-memory repository and the Express dev server |
| AWS SAM CLI | `npm run aws:local`, `sam validate` | `npm run dev` |
| ffmpeg | Converting voice notes to OGG/Opus | The MP3 is sent as audio |
| arduino-cli | Building the firmware | Not needed for the software |

```bash
git clone https://github.com/puneetnith28/Pala.git
cd Pala
npm install
npm run doctor        # what is present and what is missing; never prints secrets
npm test              # should end: 690 passed, 1 skipped (or more, as tests are added)
```

To see the whole product working, follow the five-command demo in the
[README](README.md#run-it-locally-five-commands). It needs no keys and no cloud account.

**Configuration.** To use a `.env` file:
- copy `.env.example` to `.env`, and `apps/web/.env.example` to `apps/web/.env.local`;
- replace every `replace-with-…` value, because the server refuses the placeholders;
- keep `.env` gitignored. Never commit it.

Each optional integration is explained in [docs/SETUP.md](docs/SETUP.md): Polly, Telegram,
Gemini and Bedrock.

## Where things live

An npm-workspaces monorepo:

| Path | What it is |
|---|---|
| `packages/core` | Config, auth, sun times, weather, the prediction model, the risk tracker, thresholds and the backtest |
| `packages/sim` | The seeded simulator (scenarios with injected faults) and the ERA5 replay |
| `packages/agent` | The advisory drafter (Strands Agents SDK), its prompt, its validator, the cited advisory table and the Hindi template |
| `packages/delivery` | The notification policy, Telegram, Polly speech, the audio cache, retry, demo-safe mode and the `/start` reply |
| `services/api` | Ingest, the scheduler, alerting and the HTTP routes. Entry points for Express (`server.ts`), `sam local` and Lambda (`lambda.ts`) |
| `apps/web` | The Next.js 16 dashboard: Tonight, Why, Evidence and Demo, with a read-only proxy |
| `firmware/` | `pala_probe_v0` (wiring check) and `pala_probe_v1` (the field probe) for ESP32 + DS18B20 |
| `template.yaml` | The AWS SAM stack |
| `scripts/` | Data, training, backtest, e2e, failure, soak, demo and Telegram tools |
| `data/` | Sites, historic nights, forecasts and replays |
| `docs/` | Architecture, model, deployment, evidence and every policy referred to here |

The data flow, from a reading to a warning, is drawn in the [README](README.md#how-it-works) and
explained in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Everyday commands

| Command | What it does |
|---|---|
| `npm run dev` | The API on port 3000, reloading on change |
| `npm run dev:web` | The dashboard on port 3001 |
| `npm test` | Unit and integration tests (vitest) |
| `npm run test:watch` | Tests in watch mode |
| `npm run typecheck` | TypeScript for the packages, the e2e scripts and the dashboard |
| `npm run e2e` | The whole chain, offline: probe path → prediction → alert → dashboard client |
| `npm run failures` | The failure-injection matrix |
| `npm run soak` | A week of nights under dashboard polling |
| `npm run test:coverage` | Coverage for `packages/core` |
| `npm run aws:local` then `npm run test:ddb` | DynamoDB Local, then the tests against it |
| `npm run aws:local:api` then `npm run aws:local:smoke` | The real Lambda handler under `sam local`, then a smoke test |
| `npm run sim -- --scenario calm-clear-frost --speed max` | Post a simulated night |
| `npm run evidence` | Re-run the backtest and regenerate `docs/evidence` |
| `npm run agent:evals` | The drafter's safety evals |
| `npm run hindi:sync` | Refresh the dashboard-labels table in `docs/HINDI_REVIEW.md` |

## The rules that matter most

These are the project's non-negotiables. A pull request that breaks one will not be merged, however
good the rest of it is.

### 1. Label every piece of data honestly

Every reading carries a `source`: `sensor`, `simulator` or `replay`.
- **Badges.** Every screen and every message shows the matching badge: LIVE SENSOR, SIMULATED or
  REPLAY. Never remove, hide or soften a badge.
- **Simulated data.** Never present simulated or replayed data as sensor data, and never use
  simulated nights as evidence of model accuracy.

See [docs/PROVENANCE.md](docs/PROVENANCE.md).

### 2. Claim only what the evidence shows

- **Figures.** Every accuracy or performance figure in the public documents must be in the
  claim register, [docs/CLAIMS.md](docs/CLAIMS.md). A test enforces this for the README's
  evidence section and the writeup's evidence section (`packages/core/test/claims.test.ts`).
- **New figures.** To add one, first add it to the register, with the command that produces it
  and the evidence file.
- **Status.** Say exactly what state something is in. "Deployed" is not "exercised on AWS".
  "Tested locally" is not "live". "Compiles" is not "ran in a field". Keep simulated, replayed,
  scripted and real results apart.
- **Unknowns.** If something was not recorded, write "not recorded". Do not guess.

### 3. Alerts contain only cited advice

- **The advisory table.** The drafter may only recommend actions from
  `packages/agent/data/advisories.json`. Each entry carries the source quote, the source and the
  region.
- **The validator.** `packages/agent/src/validate.ts` rejects any number, dose or action that
  does not come from the tools or a cited advisory. Do not loosen it to get a draft through. If
  the agent fails, the fixed Hindi template is sent, and that is the intended behaviour.
- **New advisories** need a real, citable source: ICAR-CRIDA, an IMD agromet bulletin, or a
  state agricultural university. Give the quote and the link or the bulletin reference.

See [docs/AGENT_SAFETY.md](docs/AGENT_SAFETY.md).

### 4. Hindi is reviewed by people, not machines

- **The record.** Every Hindi line is listed in [docs/HINDI_REVIEW.md](docs/HINDI_REVIEW.md).
  Lines are `pending` until a native speaker has read them aloud and approved them.
- **Never invent a review.** Never mark a line approved, and never add a reviewer's name or a
  date, unless that review really happened.
- **When you change dashboard copy** in `apps/web/src/lib/copy.ts`, run `npm run hindi:sync`.
  Changed lines go back to pending.
- **The word for frost.** Use Devanagari script, and use "पाला" for frost.

### 5. Thresholds stay marked unverified until they are verified

The potato thresholds (WATCH 4 °C, DANGER 2 °C) are placeholders, with `verified: false`, in
`packages/core/src/model/thresholds.ts`. Do not change that flag without an ICAR or state
agricultural university source, recorded in [docs/THRESHOLDS.md](docs/THRESHOLDS.md).

### 6. Never message a real person by accident

- **Dry run by default.** Delivery is a dry run by default. Real Telegram sends need
  `DELIVERY_MODE=live` and a bot token and chat id in your own `.env`.
- **Demo-safe mode.** On simulated or replayed nights, demo-safe mode caps real sends per hour.
  Keep it.
- **Tests.** Tests must never call the real Telegram, Polly or Bedrock APIs. Use the fakes and
  the scripted model already in the test suites.
- **Consent.** Never send to a chat that did not opt in.

## Writing code

- **TypeScript, strict.** `npm run typecheck` must pass. Avoid `any`. Model data with types, and
  validate everything that crosses a boundary with zod: HTTP bodies, environment config, files,
  API responses and model output.
- **Determinism.**
  - The simulator, replays and tests must give the same result on every run.
  - Use the seeded PRNG (`packages/sim/src/prng.ts`), not `Math.random()`.
  - Take time from the data or an injected clock, not straight from `Date.now()`, wherever the
    logic depends on it.
- **Small, focused modules.** Prefer many small files with one job each over one large file.
  Functions should be short, and nesting shallow (use early returns).
- **No mutation of shared data.** Return new objects rather than changing inputs in place.
- **Errors are explicit.** Never swallow an error silently. Log it with context through the
  structured logger (`packages/core/src/logger.ts`), not `console.log`. User-facing messages must
  be helpful and must not leak internals.
- **One code path.** The API's handlers run under Express, `sam local` and Lambda. Do not add
  behaviour that only works in one of them unless it really belongs to that runtime, such as the
  Lambda entry point.
- **No hard-coded secrets, keys, URLs of deployed stacks, or account ids.** Configuration comes
  from the environment or SSM.
- **Dependencies.** Every new dependency is code we have to trust and maintain. Explain in the
  pull request why it is needed. Add any third-party data or library with its licence to
  [THIRD_PARTY.md](THIRD_PARTY.md).
- **The dashboard** must stay accessible and work on a phone:
  - Hindi by default;
  - readable contrast (tested in `apps/web/test/contrast.test.ts`);
  - keyboard reachable;
  - no layout that breaks at narrow widths.

## Testing

- **Write the test first where you can.** For a bug, first add a test that fails because of the
  bug, then fix it.
- **Test real behaviour.** Assert on outputs and stored state, not on implementation details.
  Mock only the edges: Telegram, Polly, Bedrock, Gemini and the network.
- **Run before you push:**

  ```bash
  npm run typecheck && npm test && npm run e2e
  ```

  All three must pass. A pull request with a red check is not reviewed until it is green.
- **Run the extra suites** when your change touches their area:
  - the engine or policy: `npm run failures`;
  - DynamoDB code: `npm run test:ddb` against DynamoDB Local;
  - anything long-running or polling: `npm run soak`;
  - the drafter: `npm run agent:evals`.
- **Model changes** need `npm run evidence`. Commit the regenerated `docs/evidence` together with
  the change, and update [docs/CLAIMS.md](docs/CLAIMS.md) if a figure moved.
- **Coverage.** Aim for at least 80% coverage of `packages/core` (`npm run test:coverage`), and
  never lower it. New code comes with tests.
- **Skipping a test.** Never skip, delete or weaken a test to make a build pass. If a test is
  wrong, fix it and say why in the pull request.

## Docs and evidence

- **Update the docs in the same pull request as the change.** A behaviour that changed without
  its doc is an unfinished change.
- **Evidence of a real run** goes under `docs/evidence/` (`docs/evidence/aws/` for AWS). That
  covers a Polly sample, a Telegram send and a deployment check. Each file records:
  - the date and time, and the command run;
  - the output, with secrets, account ids, chat ids and the deployed API address removed;
  - what the run proves, and what it does not.

  Link it from the doc that makes the claim.
- **Writing style:**
  - plain English, short sentences, active voice;
  - absolute dates (20 December 2026, not "yesterday");
  - say what is simulated, replayed or real every time.
- **Screenshots and images** go in `docs/screenshots/` and `docs/images/`. Real footage needs a
  licence that allows reuse; credit it.

## Area guides

### Model and engine (`packages/core/src/model`)

- **Read first.** Read [docs/MODEL.md](docs/MODEL.md) and [docs/THRESHOLDS.md](docs/THRESHOLDS.md)
  first.
- **Backtest.** Held-out nights stay held out. Never tune on the evaluation nights. Report any
  change in error with the backtest command and its output.
- **The prediction target.** The minimum air temperature at the probe before sunrise. Never
  describe it as leaf or ground temperature.

### Alert policy and delivery (`packages/delivery`)

- **Read the rules first.** The five message kinds and their rules are at the top of
  `packages/delivery/src/policy.ts`. They are drawn in the README's
  [alert diagram](README.md#one-night-five-kinds-of-message).
- **Never send the same alert twice.** Keep the conditional claim that ensures this
  ([docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)).
- **Delivery outcomes.** Record each outcome per channel, with receipts. Never store a token or
  chat id in an alert record.

### Dashboard (`apps/web`)

- **Copy.** Every user-visible string lives in `apps/web/src/lib/copy.ts`, in Hindi and English.
- **The read key.** It stays on the server, in the proxy. It must never reach a client bundle.
- **Screenshots.** Check a change in a browser at phone width and desktop width, and attach
  screenshots of any visual change to the pull request.

### AWS (`template.yaml`)

- **Validate.** Run `sam validate --lint` after every template change.
- **Safe defaults.** Keep them: `DataMode=simulated`, `DeliveryMode=dry-run` and
  `LlmProvider=template`.
- **Least privilege.** Each permission is scoped to one resource or one action. Explain any new
  permission.
- **Resources.** New resources need encryption, log retention, and a deletion policy that keeps
  data.
- **No deploys from a pull request.** Contributors never deploy to the project's AWS account.
  Test with `npm run aws:local`. The maintainer deploys, following
  [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

### Firmware (`firmware/`)

- **Build.** Follow [firmware/README.md](firmware/README.md) and compile with arduino-cli before
  opening a pull request:

  ```bash
  arduino-cli compile --fqbn esp32:esp32:esp32 firmware/pala_probe_v1
  ```

- **The device's guarantees.** Do not break:
  - no reading before NTP sync;
  - `-127` and `85.0` are discarded;
  - the six-hour buffer resends oldest first;
  - certificate checks are never disabled.
- **Payload changes** must match [docs/PAYLOAD.md](docs/PAYLOAD.md) and the API's zod schema, in
  the same pull request.
- **Say what you tested.** Only compiled? Ran on a bench? Ran a night in a field? Each is useful;
  they are not the same.

## Security and secrets

- **Never commit secrets:**
  - `.env` files (other than `.env.example`);
  - `firmware/**/secrets.h`;
  - AWS keys, the Telegram bot token, chat ids, the Gemini key, device, admin or read keys;
  - account ids.

  `.gitignore` covers the usual files. Check your diff before every commit:

  ```bash
  git diff --cached | grep -nE 'AKIA|ASIA|AIza|[0-9]{8,10}:[A-Za-z0-9_-]{35}|BEGIN [A-Z ]*PRIVATE KEY'
  ```

- **If a secret leaks:**
  - tell the maintainer at once;
  - rotate the secret, because deleting the commit is not enough;
  - do not push again until the history is cleaned.
- **Report vulnerabilities privately.** Open an issue titled **"Security report: please contact
  me privately"** with no details, and the maintainer will reach you. Do not describe the problem
  in a public issue or pull request.
- **Keys and controls.** Existing controls and the results of past scans are in
  [docs/SECURITY.md](docs/SECURITY.md).
  - Device, admin and read keys are compared in constant time.
  - Keep them that way, and keep the API Gateway throttling.

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/), as the history does:

```text
<type>(<optional scope>): <imperative summary, under 72 characters>

<a short body: what changed and why>
```

- **Types:** `feat`, `fix`, `docs`, `test`, `refactor`, `perf`, `chore`, `ci`.
- **Scopes.** `web`, `aws`, `voice` and `deploy` appear in the history so far. For other areas,
  use the folder name: `core`, `sim`, `agent`, `delivery`, `api` or `firmware`.
- **Imperative mood.** "add the shield guide", not "added" or "adds".
- **One logical change per commit.** Do not mix a refactor with a behaviour change.

Examples from this repository:

```text
fix(web): show a loading state on the Why page
docs: record the Bedrock attempt: discovery works, inference refused
feat(aws): one-command local AWS stack with a smoke test
```

## Pull requests

1. **Fork and branch.** Fork the repository and create a branch from `main`, for example
   `fix/why-loading-state` or `feat/shield-guide`.
2. **Keep it small.** A small pull request that does one thing is reviewed quickly. A large one
   waits.
3. **Rebase on `main`** before you open it, and again if it falls behind.
4. **Fill in the description:**
   - **What and why:** the problem and how this solves it. Link the issue.
   - **How it was tested:** the commands you ran, and their results.
   - **Data mode:** whether it touches simulated, replayed or live behaviour.
   - **Screenshots:** for any visual change, at phone and desktop width.
   - **Docs:** which docs you updated.
5. **Check the list below** before you ask for review.

### Checklist

- [ ] `npm run typecheck`, `npm test` and `npm run e2e` pass.
- [ ] New or changed behaviour has tests; no test was skipped or weakened.
- [ ] Data stays labelled: no SIMULATED or REPLAY badge was removed or blurred.
- [ ] No new figure or status claim without an entry in [docs/CLAIMS.md](docs/CLAIMS.md) and
      evidence.
- [ ] Alert advice comes only from the cited advisory table.
- [ ] Any new or changed Hindi line is marked pending in
      [docs/HINDI_REVIEW.md](docs/HINDI_REVIEW.md).
- [ ] No real Telegram, Polly or Bedrock call in tests; delivery stays a dry run by default.
- [ ] No secrets, chat ids, account ids or deployed URLs in the diff.
- [ ] Docs updated; `sam validate --lint` passes if `template.yaml` changed.
- [ ] The firmware compiles if `firmware/` changed.

### Review

- **Response time.** The maintainer aims to respond within **7 days**.
- **Review comments are about the change, not about you.** Please answer each comment, either
  with a fix or with a reason.
- **Merging.** A change is merged when the checks are green, the review has no open blocking
  comments, and the rules above are met. The final commit message follows the format
  above.

## Licence

Pala is licensed under [Apache-2.0](LICENSE).
- **Your contributions.** Unless you state otherwise, any contribution you submit is licensed
  under the same terms (section 5 of the licence). You do not need to sign a separate agreement.
- **Only submit work you have the right to share.** For third-party code, data or media, give
  its source and licence, and add it to [THIRD_PARTY.md](THIRD_PARTY.md).
- **Weather data** is from Open-Meteo (CC BY 4.0) and ERA5 (Copernicus). Keep the attribution in
  [data/README.md](data/README.md) intact.

## Getting help

- **Questions about the code or the docs:** open an issue with the `question` label, saying what
  you tried.
- **Want to help but not sure where?** Look at [KNOWN_ISSUES.md](KNOWN_ISSUES.md), or open an
  issue saying what you are good at.
- **Conduct or security concerns:** the private route in
  [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md#reporting).

Thank you for making Pala more useful, and more truthful, for the farmers who rely on it.
