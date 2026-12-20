# Capture-ready states

This document lists each state worth showing, with the exact commands to reach it. Video planning is not
covered here. Every state assumes the README demo is running: the API on port 3000 (`npm run dev`)
and the dashboard on port 3001 (`npm run dev:web`), started with these local values:

```bash
# Terminal 1 (simulated). For replay states, use DATA_MODE=replay and the replay-farrukhabad device instead.
DATA_MODE=simulated DEVICE_API_KEYS=sim-farrukhabad:local-device-key ADMIN_API_KEY=local-admin-key npm run dev
# Terminal 2
PALA_API_URL=http://localhost:3000 DEMO_ACCESS_KEY=local-demo-access-key ADMIN_API_KEY=local-admin-key npm run dev:web
# Terminal 3, for the commands below
export ADMIN_API_KEY=local-admin-key
```

The time column was measured on 20 December 2026. It is the time for the command to return, after which
the state is on screen at the next dashboard poll (every 5 s in demo modes).

| # | State | How to reach it | Time | Badge on screen |
|---|---|---|---|---|
| 1 | **DANGER tonight**: hero, cited actions, the chart with the band, and the voice alert | `npm run demo:seed -- --until danger`, then open `http://localhost:3001/tonight` | 1.0 s | SIMULATED |
| 2 | **WATCH tonight**: the first alert of the night | `npm run demo:seed -- --until watch` | 0.9 s | SIMULATED |
| 3 | **Voice alert**: the transcript plus the player (a labelled placeholder tone without AWS credentials) | State 1, then press "Play voice alert" (on phones it sits under the actions) | +1 click | SIMULATED, with the placeholder-audio note |
| 4 | **Why this warning**: each model's estimate, the final estimate, the gate, and the agent trace with sources | State 1, then open `/why` | +1 click | SIMULATED |
| 5 | **Evidence**: the held-out backtest, the error by hour, and coverage | Open `/evidence`. It is static and needs no API. | instant | The caveat line: ERA5 stands in for the field probe |
| 6 | **Replayed real night**: the coldest clear and calm ERA5 night | API with `DATA_MODE=replay DEVICE_API_KEYS=replay-farrukhabad:local-device-key FORECAST_SOURCE=fixture FORECAST_FIXTURE=data/fixtures/forecast-farrukhabad-2017-01-11.json`, then `npm run demo:seed -- --source 2017-01-11 --until watch` | 1.0 s | REPLAY |
| 7 | **Replay firming up live**: the prediction moving as the night plays | State 6 set-up, then `npm run demo:seed -- --source 2017-01-11 --speed 600` (about 90 s for the night) | starts at once | REPLAY |
| 8 | **Quiet night**: GREEN, no actions | `npm run demo:seed -- --source cloudy-mild --speed 600`. GREEN is confirmed within about 5 s (two runs) and stays while the night plays (about 85 s). After sunrise the page moves on to the next evening. | about 5 s | SIMULATED |
| 9 | **Sensor stopped**: stale banner, last data kept | `npm run demo:seed -- --source sensor-offline`. The banner appears once the last reading is more than 5 minutes old in wall time. | 1 s + 5 min | SIMULATED |
| 10 | **API down**: banner with Retry, last data kept | Stop terminal 1 (Ctrl+C), then restart it to show recovery | instant | the badge stays visible |
| 11 | **Hindi / English** | The language toggle in the header; the choice is remembered | instant | n/a |
| 12 | **Demo page** (for the operator, not for farmers) | `http://localhost:3001/demo`, key `local-demo-access-key` | instant | the current mode |
| 13 | **Architecture slide source** | [ARCHITECTURE.md](ARCHITECTURE.md): the Mermaid diagram renders on GitHub; the README has a compact version | n/a | n/a |

Reset between takes with `npm run demo:reset`. Every `demo:seed` already resets first.

## Physical probe (if the hardware is in hand)

The hardware has not arrived, so no live-probe state can be captured yet. When it is in hand:

1. Flash `firmware/pala_probe_v1` with a `secrets.h` copied from `secrets.example.h`: Wi-Fi,
   the API URL and the device key. It must be at least 16 characters with a live sensor.
2. Start the API with `DATA_MODE=live DEVICE_API_KEYS=pala-dev-1:<that key>`. The badge reads
   LIVE SENSOR.
3. Ice-water test: dip the probe in stirred ice water. The reading should settle near 0 °C
   within the DS18B20's ±0.5 °C. Log the result in [CALIBRATION.md](CALIBRATION.md) before
   saying "works with a real probe" (see [CLAIMS.md](CLAIMS.md)).
4. Wi-Fi drop: switch the hotspot off for a few minutes. The probe buffers up to six hours and
   re-sends in order; late readings are flagged.

Without the hardware, use state 1 or 6 with the SIMULATED or REPLAY badge visible. Never present
them as a live sensor.

## Outside footage

None is used. Every screen shown comes from this repository. If outside footage is added later,
record its source and licence here before it is used.
