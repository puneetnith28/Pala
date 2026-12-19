# Ice-water calibration and sanity protocol

The test checks the probe before it is trusted, and gives an honest on-camera moment.
It needs the physical probe. **Status: not yet performed** (no hardware in hand on
19 December 2026). Do not quote an offset until the log below has a real entry.

## Equipment
- The assembled probe running `firmware/pala_probe_v0` (serial read-out)
- An insulated cup (a thermos or a foam cup)
- Crushed ice and cold tap water
- Optional: a second thermometer, or a phone with a temperature reading, for the room check

## Procedure
1. Fill the cup to the top with crushed ice, then add cold water until it just covers the ice.
   Stir for 30 seconds. A well-stirred slush sits close to 0 °C.
2. Put the probe tip in the middle of the slush. It must not touch the cup wall or the bottom,
   and must not poke out of the surface, because either skews the reading.
3. Stir gently and wait until the median-of-three reading on the serial monitor stays within
   ±0.1 °C for 60 seconds.
4. Record the settled reading as `R_ice`. The calibration offset is
   `calibrationOffsetC = 0.0 - R_ice`. For example, a probe reading 0.3 °C gets an offset of
   -0.3.
5. Room check: leave the probe in still room air for five minutes, away from your hand, a
   laptop or sunlight. Compare it with the second thermometer if you have one. Write down
   both values; this is a sanity check, not a calibration.
6. Optional on-camera clip: record 60 seconds of the dashboard while the probe goes from room
   air into the slush, with the LIVE SENSOR badge visible.

## Applying the offset
- Store the offset on the device record (`calibrationOffsetC` in device metadata, see
  DATA_MODEL.md). The API adds it to each `source=sensor` reading at ingest and tags the
  reading `calibrated`.
- The offset is limited to ±5 °C. A larger difference means a wiring or probe fault, not
  something to calibrate away.
- A single ice point corrects a constant bias only. It does not prove accuracy at other
  temperatures, so we never claim meteorological-grade accuracy.

## Log

| Date | Probe | R_ice (°C) | Offset (°C) | Room reading vs reference | Notes |
|---|---|---|---|---|---|
| | | | | | not yet performed |
