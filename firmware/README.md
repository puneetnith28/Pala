# Firmware (ESP32 + DS18B20)

| Sketch | Purpose |
|---|---|
| `pala_probe_v0` | Reads the probe once per second over serial (raw and median of three). Proves the wiring |
| `pala_probe_v1` | One reading per minute, NTP-synced UTC timestamps, POST to the Pala API, and a six-hour in-RAM ring buffer that resends readings oldest-first after a Wi-Fi outage |

Wiring and bill of materials: [docs/HARDWARE.md](../docs/HARDWARE.md). Payload contract:
[docs/PAYLOAD.md](../docs/PAYLOAD.md).

## Build and flash (arduino-cli)

```bash
arduino-cli config add board_manager.additional_urls https://espressif.github.io/arduino-esp32/package_esp32_index.json
arduino-cli core update-index
arduino-cli core install esp32:esp32@2.0.17
arduino-cli lib install OneWire DallasTemperature

cp firmware/pala_probe_v1/secrets.example.h firmware/pala_probe_v1/secrets.h   # then edit; gitignored
arduino-cli compile --fqbn esp32:esp32:esp32 firmware/pala_probe_v1
arduino-cli upload  --fqbn esp32:esp32:esp32 -p /dev/ttyUSB0 firmware/pala_probe_v1
arduino-cli monitor -p /dev/ttyUSB0 -c baudrate=115200
```

Verified on 19 December 2026: both sketches compile for `esp32:esp32:esp32` with core 2.0.17,
OneWire 2.3.8 and DallasTemperature 4.1.0 (v1 uses 59% of flash and 15% of RAM). They have not
yet run on hardware. Core 2.0.17 is used because the 4.x core installs libraries for every
chip variant and needs well over 7 GB of disk.

## Behaviour notes
- No reading is taken before NTP sync, because a wrong clock corrupts every cooling-curve fit.
- -127 (probe missing) and 85.0 (power-on default) are discarded on the device; the API also
  rejects them.
- Send results: 202/200 removes the reading from the buffer; 400 drops it (it can never
  succeed); 401, 429, 5xx and network errors keep it and back off exponentially from 2 s to
  5 min.
- Local development uses plain HTTP to the laptop. For HTTPS, define `PALA_ROOT_CA` in
  `secrets.h`. The firmware never disables certificate checks.
