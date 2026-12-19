# Pala: one-page specification

## Problem
On clear, calm winter nights, radiation frost can damage potato and other crops in the
Indo-Gangetic plain. After the cold spell of 16-21 January 2023, Down To Earth reported potato
damage of 30-40% in some fields, and up to 80% for late-sown crops, across Punjab, Rajasthan,
Haryana, Uttar Pradesh and Madhya Pradesh. District forecasts describe a grid cell. FAO notes
that cold air drains to low spots, so a single field can be colder than the forecast suggests.

## Who it is for
A **composite persona** (not a real individual): a smallholder potato farmer in Uttar
Pradesh's potato belt who reads Hindi more comfortably than English and has a basic phone.

## Claim to test against reality
> Pala predicts tonight's minimum temperature at your own field and tells you what to do, in
> Hindi, hours before it happens.

## What Pala does
1. A temperature probe in the field (ESP32 + DS18B20), or a labelled simulator or replay,
   posts a reading every minute.
2. After sunset, the prediction engine estimates tonight's minimum temperature with an
   uncertainty band, using the evening cooling curve, dew point and the weather forecast.
3. The risk level (GREEN / WATCH / DANGER) drives an alert whose actions come only from
   cited government or university advisories.
4. The alert is delivered as Hindi text and voice, and shown on a mobile-first dashboard.

## Three demo moments
1. The live probe goes into ice water and the curve falls on the dashboard (only if the
   hardware is in hand).
2. A replay of a real historic frost night, where the prediction firms up as the night goes on.
3. A Hindi voice alert with a cited action list.

## Non-goals
- Multi-field or multi-farmer accounts
- Farmer login or user management
- A native mobile app
- Sensors other than temperature (and optionally humidity)
- Payments
- Blockchain
- SMS delivery
- Agronomic advice that is not taken from a cited source

## Cut order (drop from the top when time runs short)
1. Telegram voice delivery
2. Conversational follow-up from the agent
3. Audio caching
4. Visual polish beyond clarity
5. Replay-night variety (keep one frost night)

**Never cut:** ingestion, the cooling-curve prediction, the honest backtest, the dashboard
chart and hero card, the end-to-end script, and the provenance labels.

## Honesty rules
See [PROVENANCE.md](PROVENANCE.md). No field-accuracy number is promised before it has been
measured.
