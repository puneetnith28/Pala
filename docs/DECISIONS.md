# Decisions

Each entry records what was decided, why, and what it costs. Newest decisions go at the end.

## Architecture

1. **TypeScript everywhere except firmware.** One language and shared zod contracts across
   simulator, API, model, agent and dashboard.
2. **HTTPS ingestion through API Gateway, Lambda and DynamoDB, not AWS IoT Core.** These
   services are on the organisers' list, the ESP32 can POST JSON, and no certificate
   provisioning is needed. MQTT and IoT Core remain a possible future extension.
3. **Handlers behind a repository interface.** The same handler code runs under the local
   Express server, `sam local`, the test suite and, later, Lambda.
4. **A pure prediction engine.** Deterministic, testable, explainable; no network or clock
   access inside the engine (the current time is passed in).
5. **Backtest against ERA5 reanalysis, split by winters, with baselines.** Public claims are
   limited to what the backtest shows.
6. **Polling instead of WebSockets** for the dashboard, for reliability during demos.
7. **No SMS and no blockchain.** Both are out of scope (see SPEC.md non-goals).

## Hardware (decided 2026-12-19)

**Decision: simulator-first, hardware optional.**

- Every pipeline stage is built and tested against the seeded simulator and the historic
  replay engine, which need no hardware.
- The ESP32 + DS18B20 firmware is written so a real probe can be added without code changes
  elsewhere. It posts the same payload contract.
- Rule: if the parts are not physically in hand by Saturday 19 December evening (IST), the
  demo uses the simulator and replay only, badged SIMULATED or REPLAY. We do not wait on
  deliveries, and we never present internet footage as our own device.
- Status: parts not yet confirmed in hand. The owner updates this line when they are.

Bill of materials and wiring: [HARDWARE.md](HARDWARE.md).

## Time and clocks (decided 2026-12-19)

**Decision: data time and wall time are kept separate.**

- *Data time* is the timestamp inside each reading. Simulated and replayed nights run on
  their own timelines (often in the past, or accelerated 60x).
- *Wall time* is when the API received a request.
- Staleness ("no reading for five minutes") uses wall time since the last received request,
  so an accelerated or historic replay is not mislabelled as offline.
- Late or out-of-order arrival is judged in data time: a reading is late when it is older
  than the newest reading already seen from the same device by more than a threshold.
- The future-timestamp guard (clock skew) applies only to `source=sensor`, because simulated
  and replayed timelines are allowed to run ahead of the wall clock.
- Reading retention (TTL) is based on wall time at receipt (see DATA_MODEL.md).

## Delivery channel: Telegram, not SMS (decided 2026-12-19)

**Decision: Telegram text and voice notes, plus an in-dashboard audio player. No SMS.**

- Telegram's Bot API can send both text and a playable Hindi voice note from a single bot token,
  free of charge, which suits farmers who are more comfortable listening than reading.
- SMS to Indian numbers can involve sender-ID and message-template registration with telecom
  operators. **I did not investigate those rules in detail**, and they could not be completed
  within a four-day event, so SMS is out of scope rather than "not allowed".
- SMS also cannot carry the voice alert. An automated voice call would need a telephony provider
  and the same registration questions.
- WhatsApp is the most likely future channel for this audience. It is noted here and not built.
- The dashboard's audio player is the fallback when Telegram is unavailable or blocked.
