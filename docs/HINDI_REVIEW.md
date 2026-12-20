# Hindi copy review record

Poor Hindi would undermine the whole farmer-first premise. Every Hindi line shown or spoken by
Pala is listed here and must be **read aloud by a native Hindi speaker** and approved before it
is shown to farmers or used in the demo. The lines were drafted with AI assistance (see
AI_USAGE_LOG.md); machine-only translation is not accepted.

Status: **pending human review** (no line approved yet, 19 December 2026).

## How to review
1. Read each Hindi line aloud. Does it sound natural to a farmer in Uttar Pradesh?
2. Check "पाला" is the right local word for frost (not "ओला", which means hail).
3. Mark awkward lines and suggest wording; update `packages/agent/src/copy.ts` or
   `packages/agent/data/advisories.json`.
4. Record your name (or initials), the date and "approved" in the tables below.

## Alert copy (`packages/agent/src/copy.ts`)

| Key | Hindi | English | Reviewer | Date | Status |
|---|---|---|---|---|---|
| `headline.DANGER` | आज रात पाला पड़ने का खतरा | Frost danger tonight | | | pending |
| `headline.WATCH` | आज रात पाले की आशंका, सतर्क रहें | Possible frost tonight, stay alert | | | pending |
| `headline.GREEN` | आज रात पाले का खतरा नहीं | No frost risk tonight | | | pending |
| `headline.UNKNOWN` | आज रात का अनुमान अभी उपलब्ध नहीं | Tonight's estimate is not available yet | | | pending |
| `minimumLine` | खेत में सबसे कम तापमान लगभग {min}°C रहने का अनुमान है (संभावित दायरा {low} से {high}°C), {time} के आसपास। | The lowest temperature in your field is expected to be about {min}°C (likely {low} to {high}°C), around {time}. | | | pending |
| `actionsIntro` | क्या करें: | What to do: | | | pending |
| `noActionsGreen` | आज रात कोई विशेष उपाय ज़रूरी नहीं। | No special action is needed tonight. | | | pending |
| `askKvk` | अपने नज़दीकी कृषि विज्ञान केंद्र (KVK) या कृषि अधिकारी से सलाह लें। | Ask your nearest Krishi Vigyan Kendra (KVK) or agriculture officer for advice. | | | pending |
| `uncertain` | यह अनुमान पक्का नहीं है; रात में दोबारा देखें। | This estimate is uncertain; check again later tonight. | | | pending |
| `degraded` | कुछ जानकारी उपलब्ध नहीं है, इसलिए अनुमान कम भरोसेमंद है। | Some data is missing, so this estimate is less reliable. | | | pending |
| `sensorOffline` | खेत का सेंसर अभी जानकारी नहीं भेज रहा; अनुमान मौसम पूर्वानुमान पर आधारित है। | The field sensor is not reporting; this estimate relies on the weather forecast. | | | pending |
| `thresholdsUnverified` | चेतावनी की सीमाएँ अभी जाँची जा रही हैं। | Warning thresholds are still being verified. | | | pending |
| `sourcePrefix` | स्रोत: | Source: | | | pending |
| `allClearHeadline` | पाले का खतरा टल गया | All clear | | | pending |
| `allClearBody` | सुबह हो गई है। आज रात के पाले का खतरा अब नहीं है। | Morning has come. The frost risk for last night has passed. | | | pending |

## Advisory actions (`packages/agent/data/advisories.json`)

| Advisory id | Hindi | Reviewer | Date | Status |
|---|---|---|---|---|
| `potato-smoke-light-irrigation-wup` | कोहरे और पाले से बचाव के लिए आलू के खेत के चारों ओर 3-4 जगह धुआँ करें और आलू की फसल में हल्की सिंचाई करें। | | | pending |
| `pulses-light-irrigation-wup` | कोहरे और पाले से बचाव के लिए वानस्पतिक अवस्था वाली चना, मटर और मसूर की फसल में हल्की सिंचाई करें। | | | pending |
| `potato-cold-stress-jharkhand` | ठंड के असर से बचाने के लिए आलू की फसल में हल्की सिंचाई करें, खेत के आसपास धुआँ करें और हवा की दिशा में आग जलाएँ। | | | pending |
| `vegetables-mulch-light-irrigation` | कोमल सब्ज़ियों में मल्चिंग (पलवार) करें, यह पाले से बचाव करती है; हल्की सिंचाई करें और खेत में पाले पर नज़र रखें। | | | pending |

## Dashboard labels (`apps/web/src/lib/copy.ts`)

| Key | Hindi | English | Reviewer | Date | Status |
|---|---|---|---|---|---|
| `nav.tonight` | आज रात | Tonight |  |  | pending |
| `nav.why` | अनुमान कैसे बना | Why |  |  | pending |
| `nav.evidence` | जाँच के नतीजे | Evidence |  |  | pending |
| `risk.GREEN` | खतरा नहीं | No risk |  |  | pending |
| `risk.WATCH` | सतर्क रहें | Watch |  |  | pending |
| `risk.DANGER` | पाले का खतरा | Frost danger |  |  | pending |
| `risk.UNKNOWN` | अनुमान उपलब्ध नहीं | Not available |  |  | pending |
| `hero.lowest` | सबसे कम तापमान का अनुमान | Lowest temperature expected |  |  | pending |
| `hero.range` | संभावित दायरा | Likely range |  |  | pending |
| `hero.at` | लगभग इस समय | At about |  |  | pending |
| `hero.forecast` | मौसम पूर्वानुमान के अनुसार | Forecast says |  |  | pending |
| `actions.title` | अभी क्या करें | What to do |  |  | pending |
| `actions.none` | आज रात कोई विशेष उपाय ज़रूरी नहीं। | No special action is needed tonight. |  |  | pending |
| `actions.source` | स्रोत | Source |  |  | pending |
| `actions.kvk` | अपने नज़दीकी कृषि विज्ञान केंद्र (KVK) से सलाह लें। | Ask your nearest Krishi Vigyan Kendra (KVK) for advice. |  |  | pending |
| `hero.title` | आज रात | Tonight |  |  | pending |
| `hero.rising` | खतरा बढ़ सकता है; अगली जाँच में पुष्टि होगी | Risk may rise; confirming on the next run |  |  | pending |
| `hero.provisional` | पहला अनुमान; अगली जाँच में पुष्टि होगी | First estimate; confirming on the next run |  |  | pending |
| `chart.afterSunset` | आज रात की रीडिंग सूर्यास्त के बाद दिखेंगी | Tonight’s readings appear after sunset |  |  | pending |
| `hero.unverified` | तापमान सीमाएँ अभी जाँची नहीं गई हैं | Thresholds not yet verified |  |  | pending |
| `hero.why` | कारण | Why |  |  | pending |
| `hero.updated` | अनुमान का समय | Estimate for |  |  | pending |
| `voice.play` | आवाज़ में सुनें | Play voice alert |  |  | pending |
| `voice.polly` | आवाज़: Amazon Polly | Spoken by Amazon Polly |  |  | pending |
| `age.lastReading` | आख़िरी रीडिंग | Last reading |  |  | pending |
| `state.waiting` | पहली रीडिंग का इंतज़ार है | Waiting for the first reading |  |  | pending |
| `state.apiDown` | Pala सर्वर से संपर्क नहीं हो पा रहा | Cannot reach the Pala server |  |  | pending |
| `state.retry` | फिर से कोशिश करें | Retry |  |  | pending |
| `state.stale` | रीडिंग पुरानी है | Reading is old |  |  | pending |
| `state.badResponse` | सर्वर से अनपेक्षित जवाब मिला | The server sent an unexpected response |  |  | pending |
| `state.waitingHint` | सेंसर या सिम्युलेटर चालू करें; पहली रीडिंग आते ही अनुमान दिखेगा। | Start the probe or the simulator; the estimate appears with the first readings. |  |  | pending |
| `state.waitingDemo` | डेमो नियंत्रण खोलें और कोई रात चलाएँ | Open the demo controls and play a night |  |  | pending |
| `state.offline` | सेंसर से रीडिंग नहीं आ रही | The sensor is not reporting |  |  | pending |
| `state.lastGood` | नीचे दिखाई गई जानकारी पुरानी हो सकती है। | The information below may be out of date. |  |  | pending |
| `state.degraded` | आज का अनुमान कम भरोसेमंद है | Less reliable tonight |  |  | pending |

## Setup test messages (`packages/delivery/src/test-message.ts`, `scripts/telegram-test.ts`)

Sent only when someone runs `npm run telegram:test -- --send`, never to farmers as alerts.

| Where | Hindi | English | Reviewer | Date | Status |
|---|---|---|---|---|---|
| Test text | Pala परीक्षण संदेश (…)। यह पाले की चेतावनी नहीं है। | Pala test message (…). This is not a frost alert. |  |  | pending |
| Test voice caption | Pala परीक्षण आवाज़ संदेश | Pala test voice note |  |  | pending |
| Test voice (spoken) | यह पाला का परीक्षण संदेश है। यह पाले की चेतावनी नहीं है। | This is a Pala test message. This is not a frost alert. |  |  | pending |

## Reply to /start (`packages/delivery/src/start-reply.ts`)

Sent when someone opens the bot and presses Start, while the API runs with live delivery.

| Where | Hindi | English | Reviewer | Date | Status |
|---|---|---|---|---|---|
| Intro | नमस्ते! यह पाला है: आलू के खेत के लिए पाले की चेतावनी। रात में पाला पड़ने का खतरा होने पर यहाँ हिंदी में संदेश और आवाज़ वाली चेतावनी आएगी, ICAR-CRIDA और IMD की सलाह के साथ। | Hello! This is Pala, a frost alert for potato fields. When frost is likely tonight, a Hindi text and voice alert arrives here, based on ICAR-CRIDA and IMD advice. |  |  | pending |
| Data source, simulated | अभी की चेतावनियाँ नकली (सिम्युलेटेड) डेटा से बनी हैं, खेत के असली सेंसर से नहीं। | Right now the alerts come from simulated data, not a real field sensor. |  |  | pending |
| Data source, replay | अभी की चेतावनियाँ किसी पुरानी रात के मौसम डेटा को दोबारा चलाकर बनी हैं, खेत के असली सेंसर से नहीं। | Right now the alerts come from a replayed past night's weather data, not a real field sensor. |  |  | pending |
| Data source, live sensor | चेतावनियाँ खेत में लगे असली सेंसर से बनती हैं। | The alerts come from a real sensor in the field. |  |  | pending |

## Numbers and speech
Display text uses Western digits ("1.5°C"), which are clearer on phones. For the voice note,
`packages/delivery/src/speech.ts` turns numbers, temperatures and times into Hindi words before
synthesis ("1.2°C" -> "एक दशमलव दो डिग्री", "सुबह 6:10" -> "सुबह छह बजकर दस मिनट",
"3-4 जगह" -> "तीन से चार जगह"; negatives use "माइनस"). Listening review of three sample clips
by a Hindi speaker: **pending** (needs Polly credentials to produce real clips).
