# Hardware: sensor node

The sensor node is optional. Pala runs end to end on the simulator and replay engine, and the
probe adds a live, honest moment when it is available.

## Bill of materials

| Qty | Part | Purpose | Notes |
|---|---|---|---|
| 1 | ESP32 development board (for example ESP32-DevKitC) | Microcontroller with Wi-Fi | 3.3 V logic |
| 1 | Waterproof DS18B20 temperature probe (stainless tip, about 1 m cable) | Air temperature | Confirm the wire colours on your probe's datasheet |
| 1 | 4.7 kΩ resistor | 1-Wire pull-up between DATA and 3.3 V | Required |
| 1 | Breadboard and jumper wires | Bench wiring | |
| 1 | USB cable (data-capable) | Power and flashing | Charge-only cables cannot flash |
| 1 | USB power bank | Outdoor power | Optional |
| 1 | SHT31 or DHT22 humidity sensor | Relative humidity | Optional; the model falls back to forecast dew point |

Prices vary by shop. Check local electronics markets first for same-day pickup, because
online delivery may arrive after the deadline.

## Decision
Recorded in [DECISIONS.md](DECISIONS.md#hardware-decided-2026-12-19).

## Wiring
See the wiring section below (added with the bench plan).
