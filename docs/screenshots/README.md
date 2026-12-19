# Dashboard reference screenshots

Captured on 19 December 2026 from the local stack (`npm run start:api` with `DATA_MODE=simulated`,
`npm run build:web` then `next start`), during the `calm-clear-frost` scenario started from
`/demo` at 600x and stopped at about 2 AM data time.

What they show, honestly:
- **SIMULATED** data from the scripted scenario, not a field probe (the badge says so).
- The forecast line is the real Open-Meteo forecast for that evening, so it does not follow the
  simulated curve.
- Alerts were made in **dry-run** delivery mode with the **placeholder tone** (no Telegram or Polly
  credentials on the capture machine); the panel says both.

| File | Screen | Viewport |
|---|---|---|
| `tonight-1080p.png` | Tonight (Hindi) | 1920x1080 |
| `tonight-phone.png` | Tonight (Hindi) | 390x844 @2x |
| `tonight-phone-en.png` | Tonight (English) | 390x844 @2x |
| `why-1080p.png` | Why | 1920x1080 |
| `evidence-1080p.png` | Evidence | 1920x1080 |
| `demo-1080p.png` | Demo controls (hidden page) | 1920x1080 |
