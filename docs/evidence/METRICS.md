# Metrics specification (agreed before results)

Implemented in `packages/core/src/backtest/metrics.ts`. Written on 19 December 2026, before
any test-winter results were inspected.

## What is measured
For each held-out night and each cutoff hour after sunset (0 to 12 h), every model predicts the
night minimum using only data available at the cutoff. The truth is the **ERA5 reanalysis night
minimum** for the site's grid cell, **not a field sensor**.

## Point error
- **MAE**: mean absolute error (°C)
- **RMSE**: root-mean-square error (°C)
- **Bias**: mean of (predicted - actual) (°C); positive means predictions are too warm

Reported per model, per cutoff hour and per forecast product.

## Event detection
Thresholds, fixed in advance: night minimum **≤ 4 °C, ≤ 2 °C, ≤ 0 °C**. For each threshold the
full contingency table is reported (events, non-events, hits, misses, false alarms, correct
negatives), together with:
- **POD** (probability of detection) = hits / events
- **FAR** (false alarm ratio) = false alarms / (hits + false alarms)
- **CSI** (critical success index) = hits / (hits + misses + false alarms)

Rates are "n/a" when their denominator is zero. **A rate is never quoted without the counts
behind it.**

## Interval check
- **Coverage** of the shipped engine's band (nominal 80%: the 10th to 90th percentile of
  training residuals) = share of nights whose actual minimum lies inside the band, with the
  sample size.

## Splits
Train on the earlier winters (2015-16 to 2021-22), test on the later winters (2022-23 to
2024-25). Nothing is tuned on test winters. See [SPLIT.md](SPLIT.md).
