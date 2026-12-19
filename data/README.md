# Data

| Folder | Contents | Produced by |
|---|---|---|
| `sites.json` | Pilot sites (coordinates, crop, field id) | Hand-written, see docs/SITE.md |
| `raw/<site>/era5-*.csv` | Hourly ERA5 reanalysis, one file per winter (1 Dec - 1 Mar), UTC | `npm run data:fetch` |
| `nights/<site>.csv` | One row per night: sunset features and the night minimum | `npm run data:nights` |
| `replays/<site>/*.csv` | Hourly data for selected replay nights | `npm run data:replays` |
| `forecasts/<site>/*.csv` | Archived forecasts (day-ahead runs, stitched runs) | `npm run data:forecast-gap` |
| `fixtures/*.json` | Recorded archived forecasts for replay nights (offline demos) | `npm run data:forecast-fixtures` |

Run `npm run data:check` for the quality report.

## Sources, licences and attribution
- **Open-Meteo** weather APIs (forecast, historical weather, historical forecast, previous runs),
  licensed CC BY 4.0. Attribution: "Weather data by Open-Meteo.com". Citation suggested by
  Open-Meteo: Zippenfenig, P. (2023). *Open-Meteo.com Weather API* [Computer software].
  Zenodo. https://doi.org/10.5281/ZENODO.7970649
- **ERA5** reanalysis (served through Open-Meteo with `models=era5`), produced by ECMWF for the
  Copernicus Climate Change Service (C3S). Citation: Hersbach, H. et al. (2023). *ERA5 hourly
  data on single levels from 1940 to present.* C3S Climate Data Store.
  https://doi.org/10.24381/cds.adbb2d47. "Contains modified Copernicus Climate Change Service
  information."
- The Open-Meteo free tier is for non-commercial use; Pala is a non-commercial hackathon
  prototype.

The citation wording above follows what the data providers publish; check it against their
current pages before any formal publication.

## What this data is not
Every file here is model data for a grid cell (reanalysis or forecast). None of it is a field
measurement. See docs/PROVENANCE.md.
