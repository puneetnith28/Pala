# Failure-injection matrix

`npm run failures` breaks one dependency at a time in the full local stack (`scripts/failures.ts`
on `scripts/lib/stack.ts`) and plays a simulated frost night through it. Every case is
automated and checked through the same routes and typed client the dashboard uses.

The engine's own data drills (gaps, flat-lines, clock jumps, impossible values) are separate: see
[evidence/drills.md](evidence/drills.md). Delivery retries and recovery are unit-tested in
`services/api/test/delivery-failure.test.ts`.

| Failure | How it is injected | Expected behaviour | Observed (automated) | What the dashboard shows |
|---|---|---|---|---|
| Storage (DynamoDB) down | Every repository call rejects for 10 readings, then recovers | API stays up; writes fail loudly; nothing is lost once the probe re-sends | `POST /readings` answers 500 and the error is logged; `GET /status` still answers. After recovery, all 547 re-sent readings are accepted and predictions resume. | "The server sent an unexpected response" banner with Retry; last data kept |
| Open-Meteo offline | Forecast source throws | Predict from the sensor curve alone; say the forecast is missing | Runs continue and DANGER is still raised; `GET /forecast` answers `available: false`; logged `forecast unavailable; predicting without it` | "Less reliable tonight" banner with the engine's reasons; no forecast line on the chart |
| LLM timeout | Model stalls past a 200 ms budget | Fall back to the cited template; never block or drop the alert | Warning sent, drafted by the template; trace reasons: `attempt 1: LLM timed out after 200 ms; attempt 2: …` | Why page: drafter "template" with the fallback reasons |
| Amazon Polly error | Speech synthesis throws | Text still goes out; voice marked failed; retried later | Text sent; voice `failed`; alert `partial`; re-tried on later runs; dead letters recorded | Alert panel: text chip "sent", voice chip "failed", no audio player |
| Telegram error | Both send methods throw HTTP 502 | Alert stored as failed with the error, retried up to 3 attempts, then left in the dead-letter log | 6 alerts stored as `failed` with error text; at most 3 attempts each; 32 dead letters; predictions unaffected | Alert panel: delivery "failed" chips; the risk itself still shown |
| Sensor stops | Wall clock moves 20 min past the last reading | Device marked stale; last data kept and labelled; no invented readings | Health `stale`; page state stays `ready` with the stale banner; no new runs (data time stops) | "Reading is old" banner with its age; last reading and chart kept |
| Duplicate readings | The same 400 readings posted twice | Idempotent: stored once, no extra runs or alerts | 400 duplicates answered 200; each reading stored once; alert count unchanged | Nothing changes |
| Sensor glitches | `sensor-glitch` scenario: -127 and 85.0 sentinels, and a +6 °C spike | Sentinels rejected; spike flagged and excluded; alerts unchanged | 3 sentinels rejected with 400; 2 spike readings stored with the `spike` flag; alert sequence and times identical to the clean night | Flagged points left off the line, with an "N sensor faults hidden from the line" note |
| Wrong keys | Bad device key; bad admin key | 401, keys never echoed, nothing stored | Both routes answer 401 without echoing the key; nothing stored | Not applicable (device and operator paths) |
| API down | The API process is stopped while the dashboard is open | Dashboard keeps its last data and says the API is unreachable | Checked by hand during dashboard work: the banner keeps the last data and offers Retry; a cold load shows the unreachable panel; Retry after a restart recovers | "Cannot reach the Pala server" banner or panel with Retry |

## Fixed while building this matrix

- **Downgrades from WATCH:** a predicted minimum hovering at the WATCH line no longer flaps
  between WATCH and GREEN. See [E2E.md](E2E.md#what-the-run-found-and-fixed) and
  [THRESHOLDS.md](THRESHOLDS.md).
- **Telegram voice upload type:** the voice upload copies the MP3 into a fresh `ArrayBuffer`
  before building the `Blob`. This is a type-safety fix found while type-checking the scripts
  against the DOM lib.

## Not covered by automation

- Real AWS outages (DynamoDB throttling, Lambda cold starts, EventBridge delays). The local stack
  stands in for them; deployment is planned, not done.
- A live LLM provider returning a valid but wrong draft. Draft validation and the agent evals
  cover this offline (`docs/evidence/agent-evals.md`); no live provider has been run.
- Real Telegram rate limits (HTTP 429 with `retry_after`). These are covered by unit tests with a fake server, not against Telegram.
