# Security and secrets hygiene

Status as of 20 December 2026, before the repository is made public.

## Secrets scan

| Check | Command (summary) | Result |
|---|---|---|
| Secret-like files ever committed | All paths in `git log --all`, matched against `.env`, `secrets.h`, `*.pem`, `credentials`, `id_rsa` | None. Only `.env.example` files are tracked. |
| Token patterns in every commit | `git log --all -p`, matched against AWS access keys (AKIA/ASIA), AWS secret keys, Telegram bot tokens, Google API keys (AIza), private-key blocks, GitHub and Slack tokens, `sk-` keys | No matches |
| Token patterns in the working tree | The same patterns over every tracked and untracked file that is not ignored | No matches |
| Private planning notes | The planning folder is gitignored and has never been committed | Confirmed |

The test suites use obviously fake values, such as a Telegram token shaped like `123456:ABC…` and
keys such as `e2e-device-key`. No real key has ever touched git, so there is nothing to rotate.

`.gitignore` covers `.env`, `.env.*` (except `.env.example`), `*.pem`,
`firmware/**/secrets.h` and `var/` (audio cache, dead letters, forecast cache).
`.env.example`, `apps/web/.env.example` and `firmware/pala_probe_v1/secrets.example.h` list every
setting, with placeholders only.

## Controls

| Area | Control | Where |
|---|---|---|
| Device keys | One key per device. Keys are compared in constant time over SHA-256 digests. A body `deviceId` that does not match the key returns 401. Duplicate keys are refused at start-up. | `packages/core/src/auth.ts`, `services/api/src/services/ingest.ts` |
| Key strength | The `.env.example` placeholders are refused in every mode. With a live sensor, device and admin keys must be at least 16 characters. | `packages/core/src/config.ts` |
| Read routes | When `READ_API_KEY` is set, every GET except `/health` needs it in `x-read-key`, checked in constant time. The Lambda refuses to start without it, or with one shorter than 16 characters, so a deployed API never has open reads. Locally it is optional. The dashboard adds the key on the server side, so the dashboard's own pages stay public; put access control in front of the dashboard host if its data must be private. | `services/api/src/app.ts`, `services/api/src/lambda.ts` |
| Admin routes | `x-admin-key` is checked in constant time. With no key set, every admin request is refused. | `services/api/src/handlers/admin.ts`, `handlers/demo.ts` |
| Throttling | API Gateway default route throttling: burst 20, 10 requests per second (`template.yaml`, `sam validate --lint` passes). The handlers have no lockout of their own. | `template.yaml` |
| Deployed secrets | The template holds no secret values and outputs none. By default the function reads SecureString parameters under `/pala/` from SSM at cold start (`ssm:GetParameters` on that path only); errors give the SSM error name, never a value. The NoEcho parameters are for `sam local`: their values would sit in the function's environment. Not yet exercised on AWS. | `template.yaml`, `services/api/src/secrets.ts` |
| Function IAM | Only what the code calls: five DynamoDB item actions on the table (`DeleteItem` only to give back an alert claim), S3 get and put on the audio bucket's `audio/*` (and listing that bucket), `polly:SynthesizeSpeech` in the Polly region, SSM reads under the prefix, and Bedrock invoke on one inference profile and model only when `LlmProvider=bedrock`. No wildcard actions (a test checks this). | `template.yaml`, `services/api/test/template.test.ts` |
| Input | Strict zod schemas on every body and query. Bodies are capped at 8 KB. Query limits are capped, and the forecast window is limited to 36 h. Audio keys must be 32 hex characters, so no path traversal. | `services/api/src` |
| CORS | Exact-match allowlist; no wildcard and no credentials | `services/api/src/http/router.ts` |
| Dashboard proxy | GET only, with a path and query allowlist. `.` and `..` segments are refused. The upstream URL is fixed on the server (no SSRF). No request headers are forwarded; the server adds the read key (`PALA_API_READ_KEY`, server-only) itself. | `apps/web/src/lib/proxy.ts` |
| Demo controls | `DEMO_ACCESS_KEY` must be at least 16 characters and is checked in constant time. Each client gets 30 requests a minute, with fail-closed pruning. There is also a global budget of 20 wrong keys a minute that a spoofed `X-Forwarded-For` cannot dodge. The admin key never leaves the dashboard server. | `apps/web/src/lib/demo-auth.ts`, `app/api/demo/[action]/route.ts` |
| Response headers | `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy` | `apps/web/next.config.ts` |
| Logs | Field names that look secret are redacted. Errors are reduced to their name and message. Telegram errors carry only the method and status. Dead letters hold no tokens or chat ids. | `packages/core/src/logger.ts`, `packages/delivery` |
| LLM | Tools are read-only over a snapshot. Severity, advisory ids and every number in the draft are validated against the snapshot and the cited table; anything else falls back to the template. Telegram messages are plain text with no parse mode. | `packages/agent`, [AGENT_SAFETY.md](AGENT_SAFETY.md) |

## Independent reviews (20 December 2026)

A security review and a code review were run by separate reviewer agents over the work since
the delivery phase. Neither found a critical or high issue.

| Finding | Severity | Disposition |
|---|---|---|
| The demo rate limiter could be dodged by spoofing `X-Forwarded-For`, and flooding it with distinct addresses cleared everyone's counts | Medium | **Fixed:** a global wrong-key budget, fail-closed pruning, and a minimum key length (tests in `apps/web/test/demo-auth.test.ts`) |
| The API accepted placeholder or short keys and has no lockout | Medium | **Fixed:** placeholder and length checks in config, and API Gateway throttling in `template.yaml` |
| Delivery recovery could send a replaced DANGER late, and gave up after about an hour | Medium | **Fixed:** only the newest message of a night is re-sent, for up to 6 h (see [FAILURES.md](FAILURES.md)) |
| Some end-to-end, failure and soak checks could pass vacuously | Medium / Low | **Fixed:** shared per-night message rules, a before-and-after prediction comparison, and the soak must see at least one warned night |
| The dashboard's age label and stale banner froze while the polled data was unchanged | Low | **Fixed:** a 30-second clock hook (`useNow`) |
| The LLM validator does not catch uncited advice written as words without numbers | Low | **Open.** The only free-text input (`notes`) is not wired up in production, and the template is the default. Listed in KNOWN_ISSUES.md. |
| Public `/status`, `/demo` and `/agent/trace/latest` show field and device ids and the LLM provider | Low | **Fixed for deployment:** every GET except `/health` needs the read key; the Lambda will not start without one |
| 400 responses echo the rejected query values and the zod error | Low | Accepted: JSON only, never rendered as HTML |
| No Content-Security-Policy | Low | **Open.** Next.js needs nonces for inline scripts. Listed in KNOWN_ISSUES.md. |
| A silent sensor stops prediction runs, so failed deliveries are not retried while it is silent | Low | **Open.** Listed in KNOWN_ISSUES.md. |
