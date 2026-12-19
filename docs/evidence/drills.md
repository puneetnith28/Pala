# Failure-mode drills for the prediction engine

In the field, data is imperfect. Each drill below is an automated test in
`packages/core/test/drills.test.ts` (run by `npm test`). Every case must return a
schema-valid prediction with an explicit degraded reason, or a clear UNKNOWN state, and never
a confident number from nonsense input.

| Drill | Expected behaviour | Status |
|---|---|---|
| Probe has no humidity sensor | Uses the forecast dew point; still predicts | Passing |
| No humidity and no forecast | Regression abstains (no invented dew point); falls back; marked degraded | Passing |
| Sensor goes offline after 2 h; prediction at 6 h | Marked degraded: "no probe reading for 4.0 h; estimate relies on older data" | Passing |
| One downward spike (-6 °C) in dense readings | Ignored: cannot fake "measured cold", risk unchanged | Passing |
| Spike as the very latest reading | Ignored: estimate unchanged | Passing |
| Only 20 minutes since sunset | Cooling curve abstains (needs 1 h); regression answers | Passing |
| Prediction requested after sunrise | Explicit UNKNOWN: "the night has ended" | Passing |
| Forecast unavailable | Predicts from the probe; marked degraded with the reason | Passing |
| No readings and no forecast | UNKNOWN: "not enough data" | Passing |

## How spikes are handled
- **At ingest:** a jump of more than 3 °C against a reading within 10 minutes is flagged
  `spike` (see DEVICE_HEALTH.md). Prediction runs exclude flagged readings.
- **In the engine:** dense readings are de-spiked with a local median of three, comparing only
  neighbours within 10 minutes. Sparse (hourly) data and genuinely fast evening cooling are left
  untouched. The held-out backtest records were regenerated after this change and are
  byte-identical.

## Where the dashboard and agent see this
`prediction.degraded` is true and `prediction.reasons` carries the plain-language cause, so the
dashboard can show "degraded" and the alert agent can add an uncertainty note.
