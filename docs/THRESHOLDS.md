# Targets, thresholds and risk levels

## Target
The prediction target is the **minimum air temperature at the probe between now and sunrise**,
plus the time at which it is expected. The probe's height is recorded with every reading. Air
temperature is not leaf or ground temperature: on a clear, calm night, plant surfaces and the
ground can be several degrees colder than the air above them. "Ground frost" (frost on surfaces)
can therefore occur while the air is above 0 °C. The two terms are never used interchangeably in
Pala's copy.

## Thresholds (per crop)

| Crop | WATCH at or below | DANGER at or below | Source | Verified |
|---|---|---|---|---|
| Potato | 4 °C | 2 °C | **UNVERIFIED placeholder** | No |

The values are deliberately conservative placeholders for air temperature. They are configured
in `packages/core/src/model/thresholds.ts` together with a `source` and a `verified` flag.
**Before they are presented as advice, they must be checked against an ICAR or state
agricultural university source.** Until then the UI calls them "advisory thresholds
(unverified)".

## Risk levels (one prediction run)

| Level | Rule |
|---|---|
| UNKNOWN | No usable prediction (for example not enough data since sunset and no forecast) |
| DANGER | Predicted minimum ≤ DANGER threshold |
| WATCH | Not DANGER, and either predicted minimum ≤ WATCH threshold, or the cold end of the uncertainty band ≤ DANGER threshold |
| GREEN | Otherwise |

The uncertainty band is an empirical range (see the model specification). The "cold end of the
band" rule lets a wide, uncertain forecast raise WATCH without crying DANGER.

## Confirmation over runs (hysteresis)
A level becomes the **confirmed** level only after two consecutive prediction runs agree. A
downgrade from DANGER also needs a clear improvement (the predicted minimum more than 0.5 °C above
the DANGER threshold). Hysteresis is applied **once**, in the prediction engine's risk tracker.
Alert delivery consumes the confirmed level and must not add a second confirmation layer, which
would delay alerts by another hour at a 30-minute run interval.

## Radiation-frost gate
FAO describes radiation frost as occurring on clear, calm nights with low dew points. When the
forecast for the rest of the night is cloudy or windy, the engine caps the risk at WATCH, unless
the probe has already measured a temperature at or below the DANGER threshold. Measured cold is
never silenced.
