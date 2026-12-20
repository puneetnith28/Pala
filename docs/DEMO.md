# Demo data and deterministic reset

The demo runs on the in-memory store, in simulated or replay mode. Nothing needs seeding beyond
the repository's own files:

| Seeded item | Where it comes from |
|---|---|
| Field | `FIELD_ID` (default `field-1`), and the site in `data/sites.json` (`SITE_ID`, default `farrukhabad`) |
| Device | `DEVICE_ID` (default `sim-farrukhabad` or `replay-farrukhabad`), registered on its first reading, with its key in `DEVICE_API_KEYS` |
| Thresholds | `packages/core/src/model/thresholds.ts`: potato WATCH at 4 °C, DANGER at 2 °C. These are unverified placeholders. |
| Advisory table | `packages/agent/data/advisories.json`, the cited advisories |
| Models | `models/*.json`, trained on the seven training winters |

## Commands

These run against a running API (`npm run dev`). Pass the same `ADMIN_API_KEY` the API was started with,
in the environment or in `.env`.

```bash
npm run demo:reset                              # empty the store (readings, predictions, alerts, notification state)
npm run demo:budget                             # Telegram delivery mode and real demo sends left this hour
npm run demo:seed                               # reset, then play the golden frost night at max speed
npm run demo:seed -- --speed 60                 # the same night at 60x (about 14 minutes)
npm run demo:seed -- --runs 5                   # five takes, checked for identical key moments
npm run demo:seed -- --source 2017-01-11        # a replay night (the API must run with DATA_MODE=replay)
npm run demo:seed -- --until danger             # stop right after the DANGER escalation, so it stays on screen
```

The dashboard's hidden `/demo` page does the same through its guarded route.

After a reset the next take sends its first alert again. With real Telegram delivery, the hourly
demo budget is not refilled by a reset; see [TELEGRAM_DEMO_CHECKLIST.md](TELEGRAM_DEMO_CHECKLIST.md).

With `--until watch` or `--until danger`, the API stops the take itself right after the first
message at that level, even at max speed. Without it, a night plays through sunrise, and the
Tonight page moves on to the coming evening. The states to capture are listed in [CAPTURE.md](CAPTURE.md).

## Golden scenarios and their key moments

Times are IST. "+h" is the time since the first reading, which is at sunset.

### Simulated frost night: `calm-clear-frost` (badged SIMULATED)

This is the only scenario that reaches DANGER. It is a scripted curve for demos, not evidence.
It plays on tonight's dates, so the clock times shift by a few minutes with the date of the
take. The key moments do not change.

| +h | IST | Message | Predicted minimum |
|---|---|---|---|
| +4h39 | 22:00 | alert WATCH | 2.84 °C |
| +6h09 | 23:30 | update WATCH | 1.48 °C |
| +6h39 | 00:00 | **escalation DANGER** | 1.27 °C |
| +8h39 | 02:00 | update DANGER | 0.03 °C |
| +12h39 | 06:00 | update DANGER | -1.05 °C |
| +13h39 | 07:00 | all-clear | n/a |

DANGER arrives about 6.8 h before the coldest reading, at 06:47 IST (see [E2E.md](E2E.md)). The
WATCH update at 23:30 already quotes a minimum below 2 °C. The tracker confirms DANGER on the next
run, half an hour later, because a level needs two runs in a row (see [THRESHOLDS.md](THRESHOLDS.md)).

### Replay: `2017-01-11`, the coldest clear and calm night in the ERA5 record (badged REPLAY)

This night uses the recorded forecast fixture (`FORECAST_SOURCE=fixture`).

| +h | IST | Message | Predicted minimum |
|---|---|---|---|
| +0h30 | 17:00 | alert WATCH | 3.15 °C |
| +15h00 | 07:30 | all-clear | n/a |

The ERA5 minimum that night was 3.4 °C, so **no replay reaches DANGER**. The replay shows the
prediction firming up on a real night. It is not a frost event. Before the alert-flapping fix,
this night sent six messages; it now sends two.

## Determinism

| Check | Result (20 December 2026) |
|---|---|
| `npm run demo:seed -- --runs 5` (simulated frost night) | 5 takes, identical key moments: readings, message kinds, levels, times from sunset and predicted minimums |
| `npm run demo:seed -- --source 2017-01-11 --runs 2` (replay) | 2 takes, identical |
| `services/api/test/demo.test.ts` | Five start-and-reset takes in a row, identical; stop in under 500 ms |

Pacing does not change the outcome. The end-to-end run at 600x produced the same messages as at
max speed ([E2E.md](E2E.md)).
