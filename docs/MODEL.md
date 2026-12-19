# Prediction engine

`predict()` (`packages/core/src/model/predict.ts`) turns tonight's probe readings and the
forecast into a minimum-temperature estimate, an uncertainty band, a risk level and a list of
reasons. It is pure: no network, no clock (the current time is passed in), no hidden state. The
same inputs always give the same output and the same `inputsHash`.

## Models

| Id | What it does | Trained on |
|---|---|---|
| B0 | Persistence: current temperature minus the typical further drop to the night minimum at this hour after sunset | Training winters (`models/b0.json`) |
| B1 | Forecast minimum between now and sunrise | Nothing (uses the forecast as given) |
| M1 | Empirical regression (FAO/UC Davis FFST style): `Tmin = c0 + c1 T_sunset + c2 Td_sunset + c3 cloud + c4 wind` | Training winters (`models/m1.json`) |
| M2 | Cooling curve fitted to the probe's own readings since sunset (exponential or Brunt-type square root), extrapolated to sunrise | Shape chosen on training winters |
| M3 | Blend: weight on M2 grows with hours of probe data and shrinks when the curve fits poorly; M1 always keeps at least 10% | Weights grid-searched on training winters (`models/m3.json`) |

The cooling-curve shapes and the regression form are modelling choices, not physical laws. They
are kept only if the backtest supports them.

### Fallback order
M3 (blend of whatever of M1 and M2 is available) → B1 → B0 → UNKNOWN. Any fallback, a missing
forecast, or missing cloud and wind values marks the prediction `degraded` and says why.

### Guard rails
- The predicted minimum is never above the latest probe reading.
- M2 needs at least one hour and three points since sunset. Its extrapolation is clamped to no
  more than 4 °C below the sunset dew point, and never above what has been measured.
- M1 falls back to training-mean cloud and wind when the forecast lacks them (degraded).

## Uncertainty band
The band is the 10th to 90th percentile of training residuals (actual minus M3) at the same
whole hour after sunset (`models/m3.json`, `bands`). It is never a hand-picked width. Fallback
models use the band widened by 1.5×. Whether the band's coverage matches its nominal 80% on
held-out winters is checked in the backtest, not assumed.

## Risk
See [THRESHOLDS.md](THRESHOLDS.md): instantaneous risk from the predicted minimum and the band's
cold end; the radiation-frost gate caps DANGER at WATCH on cloudy or windy nights unless cold
has already been measured; one hysteresis layer confirms a level over two runs.

## Training (training winters only)
`npm run train` fits everything on the seven training winters (2015-16 to 2021-22; see
`packages/core/src/model/split.ts`). Every fitting routine calls `assertTrainOnly`, which throws
if a test-winter row reaches it. Training inputs use ERA5 as the stand-in for the probe, and
ERA5 cloud and wind as "perfect prognosis" forecast features. The honest forecast baseline (B1)
is evaluated only with archived forecasts, never with ERA5.

In-sample results are recorded in `models/m3.json` (`maeByHour`): on training winters the blend
beats the regression alone after the first few hours, and the band narrows through the night.
These are **training** numbers. Held-out performance comes from the backtest on the test winters
and is the only performance that may be quoted.

## Using it
The API's prediction run (`services/api/src/services/prediction-run.ts`):
1. finds the night for the run's data time (tonight after sunset, last night before sunrise,
   otherwise the coming night);
2. reads the field's probe readings since sunset and the forecast (live with a disk cache, or a
   recorded fixture);
3. calls `predict()`;
4. stores the prediction, unless its `inputsHash` matches the latest one;
5. updates the confirmed risk level for the night.

`GET /predictions/latest` serves the result.
