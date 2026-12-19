# Pilot site and crop focus

Every number in the evidence pack is tied to one place, chosen once and documented here.

## Primary site: Farrukhabad, Uttar Pradesh (potato)

| Item | Value |
|---|---|
| Coordinates used | 27.39 N, 79.58 E (city of Farrukhabad) |
| Open-Meteo forecast grid point returned | 27.381 N, 79.542 E, elevation 157 m |
| ERA5 grid cell returned (`models=era5`) | 27.5 N, 79.5 E (0.25° grid) |
| Crop | Potato |
| Time zone | Asia/Kolkata (UTC+5:30, no daylight saving) |

**Why this site.** The January 2023 cold spell (16-21 January) is the problem evidence: Down To
Earth reported that potato was hit hardest across Punjab, Rajasthan, Haryana, Uttar Pradesh and
Madhya Pradesh. The ICAR-CRIDA / IMD agromet bulletins of that month gave frost advice for
potato in Western Uttar Pradesh. Farrukhabad lies in Uttar Pradesh's potato-growing belt, so
the demo shows a real frost-prone potato area rather than a random point.

**To confirm before quoting.** That Farrukhabad ranks among Uttar Pradesh's major potato
districts is widely reported, but it has not yet been checked against a UP horticulture
department or ICAR-CPRI source. Until it is, the README and video say "a potato-growing
district of Uttar Pradesh", not "the largest".

## Advisory region
Advice is taken only from the agromet bulletin section for the site's region
(`advisoryRegion` in `data/sites.json`). Both sites use **Western Uttar Pradesh**. For Agra
this is clear; for Farrukhabad it is an **assumption** (the district lies between the western
and central plains) to be confirmed against the IMD agromet sub-division map before the demo.

## Secondary site: Agra, Uttar Pradesh (potato)
Kept for a sanity check that results are not specific to one grid cell.

## What the site data is (and is not)
- Historic nights come from ERA5 reanalysis for a 0.25° grid cell (roughly 25-30 km across).
  This is not a field sensor; see PROVENANCE.md.
- We do not name or imply any specific village, farm or farmer.
