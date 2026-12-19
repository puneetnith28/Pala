# Dashboard UX specification

The dashboard (`apps/web`) answers one question first: **do I need to act tonight?** Everything
else (the curve, the reasoning, the evidence) supports that answer and never competes with it.

Readers: a potato farmer's family member or extension worker on a phone, and a hackathon judge
on a laptop who has never seen Pala. Both must read the situation in under ten seconds.

## Information order (Tonight screen)

1. **Provenance badge**: LIVE SENSOR, SIMULATED or REPLAY. Always visible, on every page.
2. **Risk level**: GREEN / WATCH / DANGER / UNKNOWN, as a word plus an icon plus a colour
   (never colour alone).
3. **Lowest temperature expected**, with its likely range and the time it is expected (IST).
4. **Forecast comparison**: "Forecast says X °C" from the forecast-minimum baseline (B1), shown
   only when a real forecast was available to that run; hidden otherwise.
5. **What to do**: the actions from the latest alert, each with its cited advisory source.
6. **Voice alert**: a play button (click to play; no autoplay) with the Hindi transcript.
7. **The night's curve**: probe readings, forecast, predicted minimum with band, the threshold
   lines, sunset, sunrise and "now".

## Screens

| Route | Purpose | Main content |
|---|---|---|
| `/` Tonight | Act or not | Hero card, actions, voice alert, chart, data age |
| `/why` Why | How the estimate was made | Reasons list, per-model estimates, blend weight by hours since sunset, radiation gate, agent trace (collapsible), data sources |
| `/evidence` Evidence | What we tested, honestly | Skill and accuracy by hour from `docs/evidence/summary.json`, band coverage with counts, frost-event counts, caveats; in English (technical evidence for reviewers), wording per `docs/CLAIMS.md` |
| `/demo` (hidden) | Repeatable demo takes | Scenario or replay-night picker, speed (60x, 600x, max), start, stop, reset; access key; keyboard shortcut `R` to reset |

`/demo` is not linked from navigation. It works only when the API runs in `simulated` or
`replay` mode with the in-memory repository, and every action needs the demo access key, which
is checked on the dashboard server; the admin key never reaches the browser.

## Layout

- **Phone first** (360-430 px): one column in the order above.
- **Desktop** (1280 px and wider, screenshot target 1920x1080): hero card and actions on the left,
  latest reading, chart and voice alert on the right (the alert moves under the chart so both
  columns stay balanced).
- Navigation: Tonight, Why, Evidence; language toggle हिन्दी / EN (Hindi first by default);
  provenance badge in the header.

## States (every data view handles all of these)

| State | Trigger | What the user sees |
|---|---|---|
| Loading | first fetch in flight | Skeleton blocks with fixed height (no layout jump), at most one fetch time |
| No data yet | API reachable, no readings or 404 prediction | "Waiting for the first reading" with what to do (start the probe, or open /demo) |
| Stale | newest reading older than 5 minutes (wall clock) | Amber banner "Last reading N min ago" and the age next to every number |
| Sensor offline | device health `stale` | "Sensor not reporting since HH:MM"; prediction marked UNKNOWN by the engine after one hour |
| Degraded | `prediction.degraded` | "Less reliable tonight" with the engine's reasons |
| API down | fetch error or timeout | "Cannot reach the Pala server" with a Retry button; last good data stays visible, labelled with its age |
| After sunrise | prediction UNKNOWN with the sunrise reason, or all-clear alert | "Night over" summary with the all-clear |
| Simulated / replay | `status.dataMode` | Amber SIMULATED or blue REPLAY badge; replays add the replayed date |

## Polling

Client components poll with SWR: every 5 s while a demo run is active, every 30 s otherwise.
No WebSockets. Polling pauses when the tab is hidden and resumes on focus. A failed poll keeps
the previous data and shows the API-down banner; it never blanks the screen.

## Copy deck (dashboard chrome)

Alert text itself comes from `packages/agent/src/copy.ts` and the cited advisories. The strings
below are the dashboard's own labels; all Hindi lines are listed in `docs/HINDI_REVIEW.md` and
are pending native-speaker review.

| Key | Hindi | English |
|---|---|---|
| `nav.tonight` | आज रात | Tonight |
| `nav.why` | अनुमान कैसे बना | Why |
| `nav.evidence` | जाँच के नतीजे | Evidence |
| `risk.GREEN` | खतरा नहीं | No risk |
| `risk.WATCH` | सतर्क रहें | Watch |
| `risk.DANGER` | पाले का खतरा | Frost danger |
| `risk.UNKNOWN` | अनुमान उपलब्ध नहीं | Not available |
| `hero.lowest` | सबसे कम तापमान का अनुमान | Lowest temperature expected |
| `hero.range` | संभावित दायरा | Likely range |
| `hero.at` | लगभग इस समय | At about |
| `hero.forecast` | मौसम पूर्वानुमान के अनुसार | Forecast says |
| `actions.title` | अभी क्या करें | What to do |
| `voice.play` | आवाज़ में सुनें | Play voice alert |
| `age.lastReading` | आख़िरी रीडिंग | Last reading |
| `state.waiting` | पहली रीडिंग का इंतज़ार है | Waiting for the first reading |
| `state.apiDown` | Pala सर्वर से संपर्क नहीं हो पा रहा | Cannot reach the Pala server |
| `state.retry` | फिर से कोशिश करें | Retry |
| `state.stale` | रीडिंग पुरानी है | Reading is old |
| `state.degraded` | आज का अनुमान कम भरोसेमंद है | Less reliable tonight |

## Accessibility and weight

- Touch targets at least 44 px; visible focus rings; all controls reachable by keyboard.
- Text contrast at least 4.5:1 on both the dark and light surfaces.
- Hindi text at least 16 px with line height 1.6 (Devanagari matras need the room), using Noto
  Sans Devanagari (SIL Open Font License) self-hosted through `next/font`.
- The chart has a text summary for screen readers (lowest value, time, threshold). Its in-chart
  marker labels (sunset, sunrise, now, thresholds) are the one exception to the 16 px rule: they
  are 14 px in Hindi, because the same words are in the legend and the summary.
- No images beyond the logo; the evidence page loads its chart code lazily.

## Review against the judging criteria

- **Design and usability**: one decision on screen first; risk never conveyed by colour alone;
  works on a phone.
- **Technical depth**: the curve, band and model weights are visible on `/why`, not hidden.
- **Honesty**: provenance badge everywhere; evidence page quotes generated numbers only, with
  counts beside rates and the ERA5 caveat; thresholds marked unverified.
- **Demo reliability**: `/demo` resets to a known state in one keystroke.
