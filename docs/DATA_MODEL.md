# Data model (DynamoDB single table)

One table, `pala`, with string keys `PK` and `SK`. Every query below is a key lookup or a
range query on one partition: no scans, no secondary indexes. An in-memory repository
implements the same access patterns, so the app runs without Docker or AWS.

Timestamps in sort keys are canonical UTC ISO-8601 strings
(`2026-12-19T18:30:00.000Z`, see `packages/core/src/types.ts`). They sort
lexicographically, so a time window is a `BETWEEN` on `SK`.

## Item types

| Item | PK | SK | Attributes |
|---|---|---|---|
| Reading | `DEV#<deviceId>` | `R#<ts>` | v, seq, tempC, rhPct?, heightCm, fwVersion, source, quality[], note?, receivedAt, ttl |
| Device metadata | `DEV#<deviceId>` | `META` | fieldId, heightCm, calibrationOffsetC, fwVersion?, lastSeenTs?, lastReceivedAt? |
| Field metadata | `FIELD#<fieldId>` | `META` | siteId, crop, sowingStage?, lat, lon |
| Prediction | `FIELD#<fieldId>` | `P#<predictedAtTs>` | predictedMinC, bandLowC, bandHighC, minAtTs, modelId, risk, reasons[], degraded, inputsHash, inputs |
| Alert | `FIELD#<fieldId>` | `A#<ts>` | severity, headline/body (hi, en), advisoryIds[], uncertaintyNote?, predictionInputsHash, audioRef?, delivery, channels?, receipts?, failures?, attempts?, lastError? |
| Risk tracker state | `FIELD#<fieldId>` | `STATE#RISK` | confirmed level, pending level, pending count, updatedTs |

Example reading item:

```json
{ "PK": "DEV#pala-dev-1", "SK": "R#2026-12-19T18:30:00.000Z", "v": 1, "seq": 1042,
  "tempC": 7.31, "rhPct": 78.2, "heightCm": 50, "fwVersion": "0.3.0", "source": "sensor",
  "quality": [], "receivedAt": "2026-12-19T18:30:02.114Z", "ttl": 1798309802 }
```

Example prediction item:

```json
{ "PK": "FIELD#field-1", "SK": "P#2026-12-19T15:30:00.000Z", "predictedMinC": 0.5,
  "bandLowC": -0.8, "bandHighC": 1.7, "minAtTs": "2026-12-20T00:10:00.000Z", "modelId": "M3",
  "risk": "DANGER", "reasons": ["clear sky and calm wind forecast"], "degraded": false,
  "inputsHash": "a1b2c3d4e5f60718" }
```

Example alert item after a real Telegram send (`receipts` is optional: dry runs, failed
channels and alerts stored before it existed have none, and they still load):

```json
{ "PK": "FIELD#field-1", "SK": "A#2026-12-19T15:35:00.000Z", "severity": "WATCH", "kind": "alert",
  "delivery": "delivered", "channels": { "text": "sent", "voice": "sent" },
  "receipts": { "text":  { "messageId": 4, "sentAt": "2026-12-19T15:35:02.000Z" },
                "voice": { "messageId": 5, "sentAt": "2026-12-19T15:35:04.000Z", "method": "voice-mp3" } } }
```

`receipts` holds Telegram's `message_id` for each channel the Bot API accepted, and when it was
sent. It never holds the chat id or the bot token: the schema allows only `messageId`, `sentAt` and
the voice `method`, and strips any other key. A partial delivery keeps only the channel that went
out; a later recovery adds the re-sent channel's receipt to the ones already stored.

`failures` (optional) says why each failed channel failed: `rate-limited`, `timeout`, `network`,
`server`, `unauthorized` (401), `blocked` (403), `rejected` (other 4xx) or `speech` (the voice
note could not be made). `unauthorized`, `blocked` and `rejected` are permanent, and recovery does
not re-send those channels.

## Access patterns

| # | Need | Query |
|---|---|---|
| 1 | Latest N readings of a device | `PK = DEV#id AND begins_with(SK, 'R#')`, descending, `Limit N` |
| 2 | Readings in a time window | `PK = DEV#id AND SK BETWEEN 'R#<from>' AND 'R#<to>'`, ascending, limit capped |
| 3 | Device health (last seen) | `GetItem PK = DEV#id, SK = META` |
| 4 | Latest prediction for a field | `PK = FIELD#id AND begins_with(SK, 'P#')`, descending, `Limit 1` |
| 5 | Alert history for a field | `PK = FIELD#id AND begins_with(SK, 'A#')`, descending, limit capped |
| 6 | Risk hysteresis state | `GetItem PK = FIELD#id, SK = STATE#RISK` |

## Screen to query map

| Screen element | Access pattern |
|---|---|
| Live temperature chart (tonight since sunset) | 2 |
| "Last reading 2 min ago" and sensor-offline banner | 3 |
| Tonight hero card (risk, minimum, band, time) | 4 |
| Alert and audio panel | 5 |
| Prediction run (needs tonight's readings) | 2 |

## Writes

- **Idempotent reading write.** `PutItem` with `ConditionExpression attribute_not_exists(PK)`.
  The condition is evaluated against the item with the same `PK` and `SK`, so a retried POST
  of the same `deviceId#ts` is reported as a duplicate and stores nothing.
- **Device metadata update.** `lastSeenTs` only moves forward (a late buffered reading does
  not move it back). `lastReceivedAt` is the wall-clock time of the latest request.

## Retention (TTL)

- Readings carry `ttl` in epoch seconds: **receive time + 7 days**.
- TTL is computed from when the API received the reading, **not** from the reading's own
  timestamp. Replayed historic nights (for example January 2023) carry old timestamps; basing
  TTL on them would make DynamoDB delete replay data right after ingest.
- Predictions, alerts and metadata have no TTL.
- DynamoDB Local does not enforce TTL the same way, so tests never rely on expiry.

## Volume

One device at one reading per minute writes 1,440 readings a day, a few hundred bytes each.
A prediction every 30 minutes adds a few dozen items a night.
