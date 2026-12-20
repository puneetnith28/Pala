# Pala: a frost alert for one field, in Hindi, hours ahead

> Submission writeup draft. The AWS stack was deployed on 20 Dec 2026 and runs in simulated mode
> ([evidence](evidence/aws/deployment-live.md)). Every performance sentence
> is taken from [CLAIMS.md](CLAIMS.md).

## The problem

On clear, calm winter nights, radiation frost can damage potato and other crops across the
Indo-Gangetic plain. After the cold spell of 16 to 21 January 2023, Down To Earth reported damage
in Punjab, Rajasthan, Haryana, Uttar Pradesh and Madhya Pradesh. Potato fields lost 30 to 40% in
places, and late-sown crops up to 80%
([Down To Earth](https://www.downtoearth.org.in/climate-change/frost-causes-heavy-damage-to-potato-vegetable-crops-in-north-india-87256)).

The forecasts a farmer can get describe a whole grid cell. FAO's frost-protection guidance notes
that cold air drains to low spots, so one field can be colder than the forecast suggests. The
protections advised in ICAR-CRIDA and IMD agromet bulletins are simple: a light irrigation, or
smoke around the field. They only help with a few hours of warning that is specific to the field.

We designed for a composite persona, not a real individual: a smallholder potato farmer in
Uttar Pradesh who reads Hindi more comfortably than English and has a basic phone.

## What we built

1. **A field probe.** An ESP32 with a DS18B20 sensor reads the air every minute. It buffers six
   hours of readings when Wi-Fi drops and posts them with its own device key
   (`firmware/pala_probe_v1`). A labelled simulator and a replay of real historic nights (ERA5
   reanalysis) use the same API route.
2. **Ingest and scheduling.** Lambda-style handlers validate each reading, flag faults and late
   data, and store each reading exactly once. They run a prediction every 30 minutes, of data time in
   demos and of wall time live.
3. **A prediction engine.** It fits the evening cooling curve and blends it with a regression
   (sunset temperature, dew point, cloud, wind) and the forecast. The result is tonight's minimum
   with an empirical uncertainty band. A radiation-frost gate caps cloudy or windy nights at WATCH
   unless the probe has already measured danger-level cold.
4. **Calm notifications.** A risk tracker confirms a level over two runs and needs a clear margin
   to stand down. The policy sends one alert, an immediate escalation, updates for worse news
   only, and one all-clear after sunrise. A week-long soak test and a failure-injection matrix
   check these rules ([SOAK.md](SOAK.md), [FAILURES.md](FAILURES.md)).
5. **An advisory-grounded agent.** A Strands agent drafts the Hindi and English message using
   read-only tools over a snapshot of the night. Its output must cite entries of a curated
   advisory table and quote only real numbers, or a cited template is used instead.
6. **A Hindi voice alert.** Amazon Polly (neural voice Kajal) speaks the message, which is sent
   as a Telegram text and voice note, with retries and a dead-letter log.
7. **A dashboard.** A mobile-first, bilingual (Hindi first) Next.js dashboard has four pages:
   - **Tonight:** risk, actions and the night chart;
   - **Why:** each model's estimate and the agent trace;
   - **Evidence:** the backtest;
   - **Demo:** a hidden page for repeatable takes.

**What is real and what is not** (see [PROVENANCE.md](PROVENANCE.md)): every screen carries a
badge, LIVE SENSOR, SIMULATED or REPLAY. The model evidence comes from held-out ERA5 winters, not
from field sensors. The firmware compiles but has not yet run in a field. The crop thresholds are
unverified placeholders, and the Hindi copy is awaiting a native-speaker review.

## Where AWS fits

| Component | AWS service or tool | Role | Status |
|---|---|---|---|
| API | Amazon API Gateway (HTTP API) + AWS Lambda, defined with AWS SAM | Ingest, queries, admin and demo routes | Deployed 20 Dec 2026; `/health` and key-guarded reads answer ([evidence](evidence/aws/deployment-live.md)). Also verified with `sam local start-api` |
| Storage | Amazon DynamoDB (single table, on demand) | Readings, predictions, risk state, alerts | Tested against DynamoDB Local; defined in the deployed stack, no reading written there yet |
| Schedule | Amazon EventBridge Scheduler | A prediction run every 30 minutes for a live probe | Defined; off in the deployed stack, which runs in simulated mode |
| Agent | Strands Agents SDK (AWS open source), with Amazon Bedrock as a model provider | Drafting the cited Hindi alert | Built and tested offline with a scripted model. A Bedrock run on 20 Dec 2026 was refused at inference (`Operation not allowed`), so no model has run ([evidence](evidence/aws/bedrock-access.md)); **[after deployment]** Bedrock model id |
| Voice | Amazon Polly, neural Hindi voice Kajal | Spoken alert | Real Hindi clips produced from the local API ([evidence](evidence/aws/polly-speech-sample.md)); not yet exercised on the deployed stack |
| Dashboard | AWS Lambda function URL | Serving the Next.js dashboard | Deployed 20 Dec 2026 ([live](https://dz6v52gxcvvzetjfi3ckaow7tm0vsyrs.lambda-url.us-east-1.on.aws/), [evidence](evidence/aws/deployment-live.md)) |

## Evidence

From the held-out backtest ([evidence/backtest.md](evidence/backtest.md)). It was evaluated against the ERA5
reanalysis night minimum for one grid cell (Farrukhabad, Uttar Pradesh), on 271 nights in the
held-out winters 2022-23 to 2024-25, with ERA5 standing in for the probe. These are not field
sensors.

- Pala's estimate of tonight's minimum firms up as the night goes on: its average error falls
  from 1.16 °C at sunset to 0.57 °C twelve hours later.
- Compared with the minimum of a forecast issued a day earlier, Pala's error was 20% lower at
  sunset and 61% lower by the end of the night.
- Against a much fresher, stitched forecast, Pala only pulls ahead after about seven hours of its
  own readings.
- About three in four held-out nights fell inside Pala's uncertainty band, and at most 7% were
  colder than it.
- Pala's advice thresholds are placeholders that are being checked with agronomists.

No held-out night reached frost in the ERA5 data, so we make no claim about a frost detection rate.

## AI tools used

Claude (Anthropic), through Claude Code, was used for research and planning, implementation,
tests, documentation and independent code and security reviews. The author reviewed and
committed every change. The full log is in [AI_USAGE_LOG.md](AI_USAGE_LOG.md). Inside the
product, an LLM drafts alerts only when one is configured; by default the cited template drafts
every alert.

## Credits and licences

- Weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0).
- Historic nights use ERA5 reanalysis from the Copernicus Climate Change Service, served through
  Open-Meteo. This repository contains modified Copernicus Climate Change Service information.
- Advisories are from ICAR-CRIDA and India Meteorological Department agromet bulletins, and one Down
  To Earth article. Each entry cites its source in `packages/agent/data/advisories.json`.
- Libraries include Next.js, React, Recharts, SWR, Tailwind CSS, zod, the AWS SDK for
  JavaScript, the Strands Agents SDK and suncalc. The Hindi font is Noto Sans Devanagari
  (SIL OFL 1.1). The full list with licences is in [THIRD_PARTY.md](../THIRD_PARTY.md).
- Pala itself is released under Apache-2.0.
