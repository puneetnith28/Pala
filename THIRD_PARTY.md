# Third-party code, data and assets

Everything in this repository was written during WeMakeDevs x AWS Winter Hacks
(from 17 December 2026), except the items listed here. Each entry gives its licence and how it
is used. Update this file whenever a dependency, dataset, font, icon or image is added.

## Data

| Item | Licence | Use | Attribution |
|---|---|---|---|
| Open-Meteo forecast and historical weather APIs | CC BY 4.0 (attribution required) | Forecast context and historical nights | "Weather data by Open-Meteo.com" shown in README and dashboard |
| ERA5 reanalysis (served through Open-Meteo) | Copernicus licence (via Open-Meteo) | Historical nights for training, backtest and replay | Credited to ECMWF / Copernicus Climate Change Service; citation in data/README.md |
| Open-Meteo archived forecasts (historical forecast and previous runs APIs) | CC BY 4.0 | Honest forecast baseline and replay fixtures | "Weather data by Open-Meteo.com" |

## Libraries
Libraries are added as they are introduced. Licences come from each package's `license`
field on npm.

| Package | Licence | Use |
|---|---|---|
| zod | MIT | Runtime validation of payloads, configuration and API responses |
| typescript | Apache-2.0 | Type checking (development) |
| vitest | MIT | Test runner (development) |
| @vitest/coverage-v8 | MIT | Test coverage reports (development) |
| tsx | MIT | Running TypeScript scripts (development) |
| @types/node | MIT | Node.js type definitions (development) |
| @aws-sdk/client-dynamodb, @aws-sdk/lib-dynamodb | Apache-2.0 | DynamoDB access (local and AWS) |
| @aws-sdk/client-polly | Apache-2.0 | Hindi speech synthesis (Amazon Polly) |
| suncalc | BSD-2-Clause (per its LICENSE file) | Sunrise and sunset times |
| @strands-agents/sdk | Apache-2.0 | Alert-drafting agent (AWS open-source Strands Agents) |
| @google/genai | Apache-2.0 | Gemini model client used by the Strands Gemini provider (optional) |
| esbuild | MIT | Bundling the Lambda entry point (development) |
| express, @types/express | MIT | Local development HTTP server (adapter around the Lambda-style handlers) |
| next, react, react-dom | MIT | Dashboard (apps/web) |
| recharts | MIT | Dashboard temperature chart |
| swr | MIT | Dashboard polling |
| tailwindcss, @tailwindcss/postcss | MIT | Dashboard styling (development) |
| @fontsource/noto-sans-devanagari | SIL Open Font License 1.1 | Self-hosted Hindi font for the dashboard |
| typescript 5.9 (apps/web only) | Apache-2.0 | Next.js build-time type checking; the rest of the repository uses TypeScript 7 |
| amazon/dynamodb-local (Docker image) | Amazon DynamoDB Local licence | Local DynamoDB for development and tests |

## Starter templates
None. The repository was started from an empty initial commit.
