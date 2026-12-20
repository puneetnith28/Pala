# Claim register

Every sentence about Pala's performance in the README, writeup or video must appear here,
mapped to a generated evidence file and its caveats. Figures come from
`docs/evidence/summary.json` and `docs/evidence/backtest.md` at revision `cfa3e4b`, and
`packages/core/test/claims.test.ts` fails if they drift from the evidence. Anything not listed
here is not said.

**Standard caveat, attached to every performance claim:** evaluated against the ERA5 reanalysis
night minimum for one grid cell (Farrukhabad, Uttar Pradesh), on 271 nights in the held-out
winters 2022-23 to 2024-25, with ERA5 standing in for the probe. Not field sensors.

## Allowed claims

| Claim as it may appear | Evidence | Scope and caveats |
|---|---|---|
| "Pala's estimate of tonight's minimum firms up as the night goes on: its average error falls from 1.16 °C at sunset to 0.57 °C twelve hours later." | backtest.md §1 (day-ahead table, 0 h and 12 h) | Standard caveat. 250 nights with a day-ahead forecast. |
| "Compared with the minimum of a forecast issued a day earlier, Pala's error was 20% lower at sunset and 61% lower by the end of the night." | backtest.md §1, skill column; summary.json `skillVsForecastDayAhead` | Standard caveat. Paired on identical nights (250). A day-ahead forecast is a tougher setting than an evening forecast, so **always say "a forecast issued a day earlier"**. |
| "Against a much fresher, stitched forecast, Pala only pulls ahead after about seven hours of its own readings." | backtest.md §1, optimistic bracket table | Must accompany the previous claim whenever "beats the forecast" is implied. |
| "The dew point matters: dropping it from the regression raises the error from 1.07 °C to 1.27 °C." | backtest.md §3, dew-point ablation | Perfect-prognosis features for both variants. |
| "About three in four held-out nights fell inside Pala's uncertainty band, and at most 7% were colder than it." | calibration.md (77% overall; colder-than-band at most 7% per cutoff) | The band is nominally 80%. Under-covered in the first hours. |
| "Pala never hides measured cold: on cloudy or windy nights it caps the warning at WATCH unless the probe has already read danger-level cold." | `packages/core/src/model/gate.ts`; tests in `gate.test.ts` and `predict.test.ts` | Behaviour claim, verified by tests, not by field data. |
| "Pala's advice thresholds are placeholders that are being checked with agronomists." | THRESHOLDS.md | Must be said if thresholds appear on screen while `verified: false`. |

## Qualified claims (only in the wording given)

| Tempting claim | Allowed wording | Why |
|---|---|---|
| "Beats the forecast" | "More accurate than the minimum of a forecast issued a day earlier, in a backtest against ERA5" | Against fresher forecasts it is worse in the first hours. |
| "Accurate to about 1 °C" | "Average error about 1 °C at sunset and about 0.6 °C before dawn, against ERA5 for one grid cell" | Not field accuracy. |
| "Uses your own sensor" | "Designed to fit the evening cooling curve from a probe in your field; tested so far on reanalysis data and a simulator" | Firmware is compiled but has not yet run in a field. |

## Banned unless new evidence exists

| Claim | Reason |
|---|---|
| "Detects frost" / any frost detection rate | Zero nights at or below 2 °C or 0 °C in the held-out ERA5 data (one night at or below 4 °C). See NIGHTS.md and backtest.md §4. |
| "Saves X% of crop" | Never measured. |
| "Accurate to 1 degree in your field" | No field-sensor validation. |
| "Tested with farmers" / testimonials | No farmer testing has happened; the persona is a composite. |
| "Deployed in the field" | No probe has run in a field. "Live on AWS" is allowed only with "in simulated mode": the stack was deployed on 20 Dec 2026 and runs on simulated data ([evidence](evidence/aws/deployment-live.md)). |
| "Works with a real probe" | Until an ice-water test is filmed (CALIBRATION.md log is empty). |
| "The blend is the most accurate model all night" | False late at night: plain persistence and the bare cooling curve are more accurate after about 10 hours (backtest.md §2). |
