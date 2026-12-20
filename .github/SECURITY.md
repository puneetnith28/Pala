# Security policy

Pala sends frost warnings that farmers act on, and it holds device keys, a Telegram bot token and
AWS resources. Please report security problems privately, so they can be fixed before anyone
can use them.

## Reporting a vulnerability

- **Do not describe the problem in a public issue, pull request or discussion.**
- **Ask for a private contact.** Open an issue with the **Private contact request** form, titled
  "Security report: please contact me privately", with no details in it. The maintainer,
  [@puneetnith28](https://github.com/puneetnith28), will reach you privately.
- **When you share the details,** include:
  - what is affected: a file, a route, the firmware, or the AWS template;
  - how to reproduce the problem;
  - what an attacker could do with it.
- **Response times.** You will get an answer within **7 days**. Once a fix ships, you will be
  credited if you wish.

## A leaked secret

If you find a key, token, chat id or account id in the repository, its history, an issue or a
log:
- report it the same private way;
- do not use it;
- do not copy it anywhere else.

The secret will be rotated: deleting the commit is not enough.

## Supported versions

Only the latest commit on `main` is supported. There are no maintained release branches.

## Scope

**In scope:**
- the API (`services/api`), including its key checks and throttling;
- the dashboard (`apps/web`) and its read-only proxy;
- the alert pipeline: the agent's validator and the cited-advice rule;
- Telegram delivery;
- the firmware;
- `template.yaml` and its IAM policies.

**Out of scope:**
- denial-of-service by flooding;
- the live demo being in simulated mode, which is by design;
- problems in third-party services themselves (Telegram, AWS, Open-Meteo).

The project's controls and past secret scans are documented in
[docs/SECURITY.md](../docs/SECURITY.md).
