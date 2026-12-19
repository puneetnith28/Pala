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

The DS18B20 has three wires: power, ground and data. Red (VDD), black (GND) and yellow (DATA)
are common, but confirm with the datasheet for your probe.

```
            ESP32 DevKit                         DS18B20 probe
        +------------------+
        |             3V3  |----+-------------- VDD  (often red)
        |                  |    |
        |                  |   [4.7 kΩ]  pull-up
        |                  |    |
        |          GPIO 4  |----+-------------- DATA (often yellow)
        |                  |
        |             GND  |------------------- GND  (often black)
        +------------------+
```

- **Data pin: GPIO 4.** It is not one of the ESP32 strapping pins (GPIO 0, 2, 5, 12, 15),
  so it does not affect boot. If your board differs, change `ONE_WIRE_PIN` in the firmware.
- **Pull-up:** 4.7 kΩ between DATA and 3.3 V. Without it the probe reads -127 °C
  ("device disconnected").
- **Voltage:** the ESP32 is a 3.3 V device. Power the probe from 3V3, not 5 V.
- **Power:** USB from the laptop during development; a power bank for outdoor tests.

## Placement and radiation shield

Radiation frost forms on clear, calm nights, and FAO notes that cold air drains to low spots.
Where the probe sits therefore matters as much as the probe itself.

- **Shield.** Sunlight in the evening and radiation to a clear night sky both bias a bare
  probe. Build a simple ventilated shield from 4-6 stacked white plastic plates or cups,
  spaced about 2 cm apart, with the probe hanging in the middle so air flows past it. This is
  an improvised shield. It is not equivalent to a standard Stevenson screen, and we say so.
- **Height.** Record the probe height above the ground in `heightCm` (firmware
  `PALA_HEIGHT_CM`, and the device metadata). Weather stations measure at about 1.5-2 m, while
  crop canopy temperature at 30-50 cm can be colder on a radiation night. The height travels
  with every reading so these are never compared blindly.
- **Position.** Put the probe in the part of the field that matters to the farmer, often the
  lowest spot where cold air pools, and away from walls, tube wells, buildings and trees that
  radiate heat at night.
- **Claims.** An improvised setup does not give meteorological-grade accuracy. We describe
  readings as "probe temperature at N cm in a home-made shield".

Status: shield not yet built (no hardware in hand on 19 December 2026). The default height in
the firmware and simulator is 50 cm.

## Bench checklist
1. Wire as above with the board unplugged.
2. Plug in USB and flash `firmware/pala_probe_v0` (serial read-out only).
3. Open the serial monitor at 115200 baud. Expect room temperature that rises when you hold
   the probe tip.
4. Photograph the finished bench setup for the writeup (to be added to `docs/images/`).
