# Soak test

`npm run soak` (`scripts/soak.ts`) runs one long-lived local stack for a week of consecutive
simulated nights, posted over the device path at max speed. Four simulated dashboard tabs poll
the Tonight page's routes every 50 ms while it runs.

It runs under `node --expose-gc`, so the heap figures are measured after garbage collection. For
each night it checks the notification state machine:

- at most 8 messages;
- at most one alert, one escalation and one all-clear;
- a night with a warning ends with an all-clear;
- updates and de-escalations come at least 45 minutes after the previous message;
- no message is repeated.

## Result (7 nights, 4 dashboard clients)

| Evening | Scenario | Readings | Messages, oldest first | Heap after GC | RSS |
|---|---|---|---|---|---|
| 2026-11-20 | calm-clear-frost | 830 | alert WATCH, update WATCH, escalation DANGER, update DANGER, update DANGER, all-clear | 48.7 MB | 259 MB |
| 2026-11-21 | cloudy-mild | 831 | none | 48.4 MB | 265 MB |
| 2026-11-22 | windy-no-frost | 832 | alert WATCH, de-escalation GREEN, all-clear | 48.0 MB | 267 MB |
| 2026-11-23 | sensor-glitch | 833 | alert WATCH, update WATCH, escalation DANGER, update DANGER, all-clear | 47.2 MB | 267 MB |
| 2026-11-24 | wifi-dropout | 834 | alert WATCH, update WATCH, escalation DANGER, update DANGER, update DANGER, all-clear | 47.4 MB | 267 MB |
| 2026-11-25 | sensor-offline | 241 | none | 47.4 MB | 268 MB |
| 2026-11-26 | calm-clear-frost | 835 | alert WATCH, update WATCH, escalation DANGER, update DANGER, all-clear | 48.0 MB | 268 MB |

| Measure | Value |
|---|---|
| Readings stored | 5,236 in 34.9 s |
| Heap growth over the run | 5.9 MB (about 1.2 KB per stored reading; the in-memory store keeps every reading) |
| RSS | Flat at 259–268 MB after the first night |
| Dashboard polls | 1,958 full Tonight-page refreshes, 0 errors |
| Poll latency | p50 16 ms, p95 34 ms, max 234 ms (while ingest and prediction ran) |
| Log volume at warn or error | 0 lines |
| Dead letters | 0 |

## Reading the result

- **Memory is stable.** The heap stays flat (47–49 MB) across the week. The only growth is the
  stored readings themselves, which a real deployment keeps in DynamoDB, not in memory.
- **The alert count is sane.** Frost nights send 5–6 messages over about 13 hours. Most of them are
  updates for worse news, each at least 45 minutes apart. Mild nights send none.
- **The windy night warns once.** Its predicted minimum dips below 4 °C early in the night and
  later rises clearly above the line. The night gets one WATCH, one de-escalation and the
  all-clear. Each is a distinct message at least 45 minutes apart.
- **A sensor that dies early sends no message.** On the sensor-offline night the probe stops
  after 241 readings, and no run confirms a warning. The dashboard's stale banner and device
  health are the only signals. This is listed in [KNOWN_ISSUES.md](../KNOWN_ISSUES.md): a
  "probe silent" notification to the farmer is not built.
- The flapping fix described in [E2E.md](E2E.md) holds over the whole week: no night repeats a message.
