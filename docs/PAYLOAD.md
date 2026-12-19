# Reading payload and device authentication

The firmware, the simulator and the replay engine all post the same JSON payload to
`POST /readings`. The contract is `ReadingSchema` in `packages/core/src/types.ts`; this page
explains it.

## Payload (version 1)

```json
{
  "v": 1,
  "deviceId": "pala-dev-1",
  "ts": "2026-12-19T18:30:00Z",
  "seq": 1042,
  "tempC": 7.31,
  "rhPct": 78.2,
  "heightCm": 50,
  "fwVersion": "1.0.0",
  "source": "sensor",
  "quality": []
}
```

| Field | Type | Rules |
|---|---|---|
| `v` | integer | Payload version. Only `1` is accepted today; a future change bumps it so old firmware keeps working |
| `deviceId` | string | Lowercase letters, digits and dashes, 2-64 characters. Must match the device the API key belongs to |
| `ts` | string | UTC ISO-8601 with a trailing `Z`; stored normalised to milliseconds |
| `seq` | integer >= 0 | Increments per reading on the device; helps spot gaps |
| `tempC` | number | Air temperature in degrees C, within -40 to 60. Values outside are rejected (this includes the DS18B20 sentinels -127 and 85) |
| `rhPct` | number, optional | Relative humidity, 0-100 |
| `heightCm` | integer | Probe height above ground |
| `fwVersion` | string | Firmware, simulator or replay version |
| `source` | `sensor` \| `simulator` \| `replay` | Provenance; drives the on-screen badge |
| `quality` | string[] | Flags: `glitch`, `spike`, `lateArrival`, `interpolated`, `calibrated` |
| `note` | string, optional | Free text such as "ERA5 via Open-Meteo, interpolated from hourly" |

The idempotency key is `deviceId#ts`. Posting the same reading twice stores it once.

## Device authentication
- Each device has a static key, sent in the `x-api-key` header.
- Keys are configured in `DEVICE_API_KEYS` as `deviceId:key` pairs, kept in `.env` (and
  `firmware/**/secrets.h` on the device). Both are gitignored.
- A key authenticates exactly one device. A valid key used with another `deviceId` is
  rejected (401), so one leaked key cannot inject readings for every device.
- Keys are compared in constant time.

This is a **prototype-grade control**, and it is described that way everywhere. It does not
rotate keys, rate-limit, or protect a key extracted from a captured device. In production,
per-device certificates (for example through AWS IoT Core) or signed requests would replace
it.
