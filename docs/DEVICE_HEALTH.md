# Device health and failure modes

The rules live in `packages/core/src/health.ts`. They tag bad data rather than silently
dropping it, so problems can be counted and shown on screen.

| State or flag | Rule | Clock |
|---|---|---|
| `never-seen` | No reading received yet | - |
| `stale` | No request received for more than 5 minutes (configurable) | Wall time since the last request |
| `spike` flag | A jump of more than 3 °C between readings at most 10 minutes apart | Data time |
| `lateArrival` flag | Older than the newest reading already seen by more than 10 minutes (out of order); or, for real sensors only, received more than 10 minutes after its timestamp | Data time; wall time for sensors |
| Rejected (400) | Outside -40 to 60 °C, which includes the DS18B20 sentinels -127 and 85.0 | - |

Health fields exposed to the dashboard: `status`, `lastSeenTs` (newest data timestamp),
`lastReceivedAt` (wall time), `secondsSinceReceived`, `fwVersion` and, if the hardware
reports it, `batteryV`.

## Reproduce each failure mode

```bash
npm run sim -- --scenario sensor-glitch     # -127 / 85.0 faults (400) and a +6 C spike (flagged)
npm run sim -- --scenario wifi-dropout      # 90-minute gap; backlog arrives out of order (lateArrival)
npm run sim -- --scenario sensor-offline    # reports stop after 4 h; device turns stale 5 min later
npm run sim -- --scenario cloudy-mild       # no frost: must not raise a false alarm
npm run sim -- --scenario windy-no-frost    # mixed air: must not raise a false alarm
```

Add `--dry-run` to print payloads instead of posting them. The device-health endpoint is part
of the local API (see BACKEND.md).
