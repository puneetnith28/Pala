# Nights dataset

`npm run data:nights` turns the downloaded ERA5 winters (`data/raw/<site>/`) into one row per
night in `data/nights/<site>.csv`, plus a summary in `data/nights/<site>.summary.json`. The
build is deterministic: rebuilding gives a byte-identical file.

## Definition of a night
From sunset on an IST evening to sunrise the next morning (suncalc, checked against Open-Meteo's
published times to within two minutes). Evenings run from 1 December to the last day of
February. A night with any missing hour inside its window is excluded with a reason; nothing is
interpolated across gaps.

## Columns

| Column | Meaning |
|---|---|
| `evening`, `winter` | IST date of the evening; winter label (`2022-2023` covers Dec 2022 to Feb 2023) |
| `sunsetTs`, `sunriseTs`, `lengthH` | Night window (UTC) and its length in hours |
| `tSunsetC`, `dewSunsetC`, `rhSunsetPct` | Temperature, dew point and humidity at sunset (linear interpolation between hours) |
| `tPlus2C`, `cooling2hC` | Temperature at sunset + 2 h, and the drop over those two hours |
| `cloudEveningPct`, `windEveningKmh` | Mean cloud and wind over the first three hours after sunset |
| `cloudNightPct`, `windNightKmh` | Mean cloud and wind over the whole night |
| `tMinC`, `tMinTs` | **Target:** lowest temperature between sunset and sunrise, and when it occurred |
| `radiationLike` | Clear and calm: night-mean cloud at most 20% and wind at most 8 km/h |

The `radiationLike` thresholds are **working assumptions**, not verified values. They are set
in `DEFAULT_RADIATION_THRESHOLDS` and recorded in the summary file.

## Farrukhabad, winters 2015-16 to 2024-25 (generated 19 December 2026)
From `data/nights/farrukhabad.summary.json`:

| Quantity | Value |
|---|---|
| Nights | 903 (0 excluded) |
| Radiation-like nights | 242 |
| Lowest night minimum | 3.4 °C |
| Nights with minimum ≤ 4 °C | 7 |
| Nights with minimum ≤ 2 °C | 0 |
| Nights with minimum ≤ 0 °C | 0 |

## Important limitation: reanalysis does not show frost here
In ten winters, the ERA5 2 m minimum for this grid cell never drops below 3.4 °C. ERA5-Land
(0.1° grid) and Open-Meteo's best-match blend show the same for winter 2022-23 (minima of
3.5-4.1 °C, no hour at or below 2 °C), even though frost damaged potato in the region in
January 2023. Gridded reanalysis averages over 10-30 km and cannot represent the shallow cold
layer that forms over a field on a clear, calm night. That layer is exactly what Pala's own
probe is for.

What this means for the evidence:
- Point-error metrics (MAE, bias) against the ERA5 minimum remain valid and are reported as
  "evaluated against the ERA5 minimum, not field sensors".
- **Frost event detection (minimum ≤ 0-2 °C) cannot be evaluated on reanalysis at this site:**
  there are zero events. No detection rate is claimed.
- Evaluating true frost events would need station or field observations of nightly minimum
  temperature. This is an open data decision, recorded for the owner.
