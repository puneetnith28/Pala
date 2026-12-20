# Setup: prerequisites and accounts

Run `npm run doctor` at any time. It reports what is present without printing secret values.

## Required locally
- Node.js 20 or newer (the Strands Agents TypeScript SDK requires it)
- git
- npm (comes with Node.js)

## Optional locally (each has a fallback)
| Tool | Used for | Fallback when missing |
|---|---|---|
| Docker | DynamoDB Local, `sam local` | In-memory repository and Express dev server |
| AWS SAM CLI | `npm run aws:local` (Lambda + API Gateway emulation on DynamoDB Local) | Express dev server (`npm run dev`) |
| ffmpeg | Converting voice notes to OGG/Opus | Send the MP3 as audio instead of a voice note |

## Accounts and credentials
Credentials live only in `.env` (gitignored) or the standard AWS credential chain. Never
commit them, and never paste them into issues or logs.

| Item | Needed for | Notes |
|---|---|---|
| AWS Builder Center student verification and event check-in | Prize eligibility | Done by each team member themselves |
| AWS account with local credentials | Amazon Polly (Hindi voice), later deployment | Check which Bedrock models are enabled in your region before relying on one |
| Telegram bot token from @BotFather | Telegram delivery (optional) | Step by step in [TELEGRAM.md](TELEGRAM.md) |
| Gemini API key | Optional LLM provider for the agent | The `template` provider needs no key and is the demo default |

## Hardware (optional)
See [HARDWARE.md](HARDWARE.md). The simulator and replay engine cover every demo path
without hardware.
