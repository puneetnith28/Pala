# End-to-end run

`npm run e2e` runs two scripts, both offline (no keys, no network):

1. `scripts/e2e-ingest.ts`: simulator → HTTP → Express → handlers → store. It covers duplicates,
   late data, a wrong key and an invalid payload.
2. `scripts/e2e.ts`: the full chain, scenario by scenario, over HTTP.

The full chain each scenario runs is:

```
simulator or ERA5 replay ─▶ POST /readings (device key) ─▶ store ─▶ data-time scheduler
  ─▶ prediction ─▶ risk tracker ─▶ notification policy ─▶ cited drafter ─▶ speech
  ─▶ delivery (dry-run) ─▶ audio cache ─▶ agent trace
  ─▶ GET routes, read by the dashboard's own typed client (apps/web/src/lib/api.ts)
     and turned into the hero, chart and page state by its view models
```

`scripts/lib/stack.ts` composes the same runtime the server uses. It swaps in offline stand-ins:

| Real path | Stand-in |
|---|---|
| Open-Meteo forecast | Simulated nights: none, so the engine's no-forecast path runs. Replay: the recorded fixture. |
| LLM | The cited template drafter |
| Amazon Polly | Labelled placeholder MP3 |
| Telegram | Dry-run sender |
| DynamoDB | In-memory store |

The live paths are covered separately, with fakes, in `services/api/test/delivery-*.test.ts`.

## Scenarios and what is checked

### `calm-clear-frost` (tonight's dates, simulated)

The readings are posted with the device key, as the probe would post them. The dashboard is checked at the coldest point of the night and again after sunrise.

- The notifications are one WATCH alert, then one escalation to DANGER. Each of them:
  - cites advisories;
  - goes through dry-run delivery;
  - has a voice note that is served as real MP3 bytes and labelled as placeholder audio.
- DANGER is raised after sunset and at least 1 h before the coldest reading.
- The hero shows DANGER, and every action links its source.
- The chart has both the sensor and the predicted series.
- The forecast is reported as unavailable, not invented.
- The trace shows the template drafter.
- The page state is `ready`, with the `degraded` banner, because there is no forecast.
- By morning there are no repeated warnings, and one all-clear has been sent.
- There are no dead letters.
- A reset empties the store.

### `cloudy-mild` (demo controller)

- No WATCH or DANGER message is sent.
- The hero never shows a warning or actions.

### Replay `2017-01-11` (demo controller, coldest clear and calm ERA5 night, fixture forecast)

- The badge reads REPLAY.
- The readings keep their 2017 dates.
- The fixture forecast is served for that night.
- No DANGER is raised: the night stayed at 3.4 °C or above.
- The night gets exactly one WATCH alert and then the all-clear. The all-clear quotes no other night's minimum.

## What the run found and fixed

The replay scenario exposed alert spam on a real night. The predicted minimum swung between
3.1 and 4.4 °C, around the 4 °C WATCH line. That produced two problems:

- **Repeated level changes:** the risk tracker confirmed WATCH, GREEN, WATCH, GREEN, WATCH.
  **Fix:** clearing to GREEN now needs the minimum above WATCH + 0.5 °C. This is the same margin that already applied to leaving DANGER.
- **Repeated updates:** once the levels were steady, the policy still sent an update each time the minimum moved 1 °C in either direction.
  **Fix:** updates are now sent for worse news only, meaning a minimum more than 1 °C colder than the coldest one already announced at that level.

A third problem was the all-clear quoting the next evening's minimum (1.84 °C).
**Fix:** an all-clear carries no minimum.

The rules are in `docs/THRESHOLDS.md`; unit tests cover each case. Before the fixes, the night sent six messages; after them, it sends two.

## Timing log

The local machine runs Node 22 on Linux. Times are wall-clock for the whole `npm run e2e` command, ingest test included.

| Run | Speed | Result | Wall time | Warnings or errors logged |
|---|---|---|---|---|
| 1 | max | pass | 7.3 s | 0 |
| 2 | max | pass | 6.2 s | 0 |
| 3 | max | pass | 6.2 s | 0 |
| paced | 600x | pass | 4 min 20 s (frost 84.7 s, mild 84.7 s, replay 90.1 s) | 0 |

Per scenario at max speed: the frost night takes about 1.5 s for 847 readings, and the quiet night and the replay take about 0.3 s each.

At 60x, a night takes as long as its data at that speed: about 14 minutes for 847 one-minute readings. Run it with `npm run e2e:full -- --speed 60`.
