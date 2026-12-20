# Evidence pack

Regenerate everything with `npm run evidence` (backtest, then reports). Revision cfa3e4b, generated 2026-12-19T07:40:22.464Z.

> Evaluated against the ERA5 reanalysis minimum, not field sensors. Only these files may be quoted.

| File | Contents |
|---|---|
| [backtest.md](backtest.md) | Pala vs forecast minimum (paired skill), every model at every cutoff, ablations, threshold events |
| [errors.md](errors.md) | Worst nights per model and error by cloud, wind and temperature |
| [calibration.md](calibration.md) | Uncertainty band coverage on held-out winters |
| [forecast-gap.md](forecast-gap.md) | Forecast night minimum vs ERA5 night minimum |
| [METRICS.md](METRICS.md) | Metric definitions, fixed before results |
| [SPLIT.md](SPLIT.md) | Time split and automated leakage audit |
| [drills.md](drills.md) | Failure-mode drills for the prediction engine, each an automated test |
| [aws/](aws/README.md) | Real runs: Amazon Polly, and Telegram with Polly voice notes, with credentials and ids left out; plus the local SAM + DynamoDB Local stack |
| [agent-evals.md](agent-evals.md) | Agent evaluation results (`npm run agent:evals`) |
| [charts/mae-by-hour.svg](charts/mae-by-hour.svg) | Error vs hours after sunset |
| [charts/band-coverage.svg](charts/band-coverage.svg) | Band coverage vs hours after sunset |
| [summary.json](summary.json) | Machine-readable summary for the dashboard evidence view |
| [raw/](raw/) | Every backtest prediction (CSV) and run metadata |
