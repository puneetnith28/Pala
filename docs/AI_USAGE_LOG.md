# AI usage log

The event rules require every AI coding tool used to be listed in the writeup. This log is the
source for that section. Add a row whenever an AI tool contributes to the project.

| Date | Tool | Used for |
|---|---|---|
| 2026-12-19 | Claude (Anthropic), via Claude Code | Research and planning; scaffolding and implementation of the monorepo, configuration, data contracts, tests and documentation, reviewed and committed by the author |
| 2026-12-19 | Claude (Anthropic), via Claude Code | Data pipeline, model training and backtest scripts, evidence generation; the alert-drafting agent and its evals; delivery (Polly, Telegram, retries) |
| 2026-12-19 | Claude (Anthropic), via Claude Code | The Next.js dashboard: screens, states, accessibility and the read-only proxy; browser checks with Chrome DevTools (Lighthouse, screenshots) |
| 2026-12-20 | Claude (Anthropic), via Claude Code | End-to-end, failure-injection and soak scripts and the fixes they led to; README, architecture and writeup drafts |
| 2026-12-20 | Claude (Anthropic), via Claude Code reviewer agents | An independent code review and a security review of the delivery and dashboard work; findings and their dispositions are in [SECURITY.md](SECURITY.md) |
| 2026-12-20 | Claude (Anthropic), via Claude Code | Telegram setup and test tooling (chat-id long polling, dry-run-first test message and voice note, fake Bot API contract tests); the first real Amazon Polly run, its verification and the evidence in [evidence/aws](evidence/aws/README.md); the dashboard label naming the Polly voice. Claude Code ran the AWS commands on the author's machine with the author's own credentials, which it never read or printed |
| 2026-12-20 | Claude (Anthropic), via Claude Code | Opt-in real Telegram sends and demo-safe mode, their tests, and the first real Telegram messages (run on the author's machine with the author's bot; the token and chat id were never printed) |

Inside the product, alert drafting can use an LLM (Gemini or Amazon Bedrock through the Strands
Agents SDK). It is off by default: the cited template drafts every alert unless a provider is
configured, and no live LLM provider has been run yet. Speech is different: with AWS credentials,
Amazon Polly (not an LLM) speaks each alert's fixed text, and it has run for real since 20 December.

## Reminder
Update this file and [THIRD_PARTY.md](../THIRD_PARTY.md) at the end of every working session.
