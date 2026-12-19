# Pala

A field-level frost alert for farmers. A temperature probe in the field (or a clearly
labelled simulator or replay) feeds a prediction engine that estimates tonight's minimum
temperature from the evening cooling curve. A Hindi alert grounded in cited agricultural
advisories then tells the farmer what to do, hours before the frost.

> Work in progress for WeMakeDevs x AWS Winter Hacks (December 2026).

## Documents
- [Specification](docs/SPEC.md): scope, non-goals and cut order
- [Provenance and honesty policy](docs/PROVENANCE.md): what is real, simulated or replayed
- [Data model](docs/DATA_MODEL.md): DynamoDB single-table design
- [Evidence pack](docs/evidence/README.md): held-out backtest, error analysis, band calibration
- [Claim register](docs/CLAIMS.md): what may and may not be said about performance

## Development

Requires Node.js 20 or newer.

```bash
npm install
npm test
npm run typecheck
```

## Data attribution
Weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0). Historic nights use ERA5
reanalysis from the Copernicus Climate Change Service; this repository contains modified
Copernicus Climate Change Service information. Details and citations: [data/README.md](data/README.md).

## Licence
Apache-2.0. Third-party data and libraries are listed in [THIRD_PARTY.md](THIRD_PARTY.md).
