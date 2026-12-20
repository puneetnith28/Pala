# Amazon Polly: first real Hindi voice note

Recorded on 20 December 2026, about 09:25 IST, on the author's development machine. AWS
credentials were the local default profile (`~/.aws`, region `us-east-1`). The account id, key ids
and local paths are left out below; nothing else was changed in the output.

## What ran

```bash
npm run speech:sample -- --out <local path>/polly-sample.mp3
```

The script drafts the alert for a **replayed** night with the cited template, and speaks it
exactly as delivery does. The night is 2017-01-11, ERA5 reanalysis, badged REPLAY, three hours
after sunset, a WATCH moment. It is not a live sensor reading.

```text
Night: 2017-01-11 (REPLAY), 3 h after sunset, risk WATCH
Transcript (309 characters): आज रात पाले की आशंका, सतर्क रहें। खेत में सबसे कम तापमान लगभग तीन दशमलव छह डिग्री रहने का अनुमान है, संभावित दायरा एक दशमलव आठ से पाँच दशमलव एक डिग्री, सुबह सात बजकर तीन मिनट के आसपास। क्या करें। कोहरे और पाले से बचाव के लिए आलू के खेत के चारों ओर तीन से चार जगह धुआँ करें और आलू की फसल में हल्की सिंचाई करें।
Voice: Amazon Polly Kajal (neural) in us-east-1
Wrote 130652 bytes of MP3 to <local path>/polly-sample.mp3
```

The primary voice answered: Kajal, neural engine. The Aditi fallback was not needed.

## The file

The clip is kept here as [polly-kajal-watch-2017-01-11.mp3](polly-kajal-watch-2017-01-11.mp3).

| Check | Command | Result |
|---|---|---|
| Type | `file` | `Audio file with ID3 version 2.4.0, contains: MPEG ADTS, layer III, v2, 48 kbps, 24 kHz, Monaural` |
| First bytes | `xxd -l 16` | `4944 3304 …` (`ID3`, version 2.4) |
| Size | `stat` | 130,652 bytes |
| Stream | `ffprobe` | `codec_name=mp3`, `sample_rate=24000`, `channels=1`, `bit_rate=48016` |
| Duration | `ffprobe` | 21.768 s |
| Encoder tag | `ffprobe -show_entries format_tags` | `encoder=Lavf61.7.103` |
| Levels | `ffmpeg -af volumedetect` | mean −23.9 dB, max −8.9 dB |
| Pauses | `ffmpeg -af silencedetect=noise=-35dB:d=0.3` | 3 pauses, consistent with sentence breaks |
| SHA-256 | `sha256sum` | `d2b34ce4ff849a18b0ab3a02c4c036a3af245d39029b0192db2ac2f8d8300dbf` |

It is not the placeholder tone, which is 2,828 bytes (`packages/delivery/assets/placeholder-alert.mp3`).
The checks show a real speech-like signal. On 20 December 2026 the author listened to this clip:
the voice sounds female, and it is clear and understandable. That is an audio check, not a
linguistic review. Whether the Hindi sounds natural to a farmer still needs a native speaker to
listen ([HINDI_REVIEW.md](../../HINDI_REVIEW.md)).

## Inside the alert pipeline

The same credentials were then used with the local API in simulated mode
(`DATA_MODE=simulated`, `npx tsx services/api/src/server.ts`), playing the seeded simulated
frost night with `npm run demo:seed`. The six stored alerts were:

```text
alert WATCH          voice=Kajal placeholder=False delivery=dry-run audio=True
update WATCH         voice=Kajal placeholder=False delivery=dry-run audio=True
escalation DANGER    voice=Kajal placeholder=False delivery=dry-run audio=True
update DANGER        voice=Kajal placeholder=False delivery=dry-run audio=True
update DANGER        voice=Kajal placeholder=False delivery=dry-run audio=True
all-clear GREEN      voice=Kajal placeholder=False delivery=dry-run audio=True
```

The DANGER escalation clip was fetched from the dashboard's audio route:
`GET /audio/{key}` returned `HTTP 200 audio/mpeg 129068 bytes`. `ffprobe` read it as MP3, 24 kHz,
21.504 s.

So with AWS credentials configured, the API speaks every alert with Polly, and the dashboard
plays that audio. The readings were **simulated**. Telegram delivery was a **dry run**: nothing
was sent to any phone.

## Limitations

- **Polly only.** No other AWS service ran here: nothing is deployed, and Bedrock and DynamoDB in
  the cloud were not used.
- **Longer than budgeted.** The speech builder keeps the text within 320 characters on the
  assumption of about 20 seconds. Kajal took 21.8 s for 309 characters, so that assumption is
  about 10% optimistic.
- **Hindi not yet reviewed by a native speaker.** The author's listening check (female voice, clear, understandable; 20 December 2026) is not a native-speaker review of the wording, which is still pending.
