# Time split and leakage audit

## The split (frozen before any test result was computed)

| Split | Winters | Use |
|---|---|---|
| Train | 2015-16, 2016-17, 2017-18, 2018-19, 2019-20, 2020-21, 2021-22 | Fit B0 drops, M1 coefficients, M2 shape, M3 blend weights and band quantiles |
| Test | 2022-23, 2023-24, 2024-25 | Backtest only; nothing is tuned on these winters |

The split is by whole winters, in time order: every test winter is later than every training
winter, so nothing from the "future" informs the fit. It is defined once, in
`packages/core/src/model/split.ts`.

## Automated audit (`packages/core/test/split-audit.test.ts`, run by `npm test`)
1. Train and test winters are disjoint, cover every winter in the dataset, and test is later
   than train.
2. Every model file (`models/b0.json`, `m1.json`, `m3.json`) records exactly the training
   winters and the training night count.
3. **Retraining from training winters alone reproduces every committed parameter exactly.**
   This shows the committed models contain no test-winter information, and that training is
   deterministic.
4. Every fitting routine (`trainB0`, `trainM1`, `trainBlend`) throws if a single test-winter row
   reaches it (`assertTrainOnly`).
5. Across every test night and cutoff hour, the harness never exposes a probe reading
   timestamped after the cutoff.

## Remaining caveats (stated, not hidden)
- **Forecast inputs.** The headline backtest uses day-ahead archived forecasts, which contain
  nothing from after the cutoff. The stitched historical-forecast archive is reported only as an
  optimistic bracket: its later hours come from model runs started after the cutoff.
- **Perfect-prognosis training.** M1 is trained with ERA5 cloud and wind. At test time it gets
  archived forecast values instead, so test error includes the forecast's own error, which is
  the honest setting.
- **Hyperparameter choice** (M1 variant, blend grid, M2 shape) used winter-level
  cross-validation or in-sample error on training winters only, never test error.
