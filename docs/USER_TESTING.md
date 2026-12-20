# Testing Pala with five people

**Status: no sessions run yet. The results table below is empty on purpose.** Fill a row only
after a real session with a real person. Do not invent participants, quotes or scores, and do not
write "tested with farmers" anywhere until rows exist that show it ([CLAIMS.md](CLAIMS.md)).

## What this test can and cannot show

- **It can show:** whether people understand the Tonight page, notice that the data is simulated,
  find the advice and the reasons, and understand the Hindi voice note.
- **It cannot show:** that Pala predicts frost in a real field. The live stack runs on SIMULATED
  readings, and no probe has run in a field.

## Who to ask (five people)

Aim for this mix. Write down only the role, never a name.

| Slot | Who | Why |
|---|---|---|
| P1, P2 | Someone who farms, or a family member who helps on a farm, ideally potato growers in Uttar Pradesh | The real audience: Hindi, phone, little time |
| P3 | Someone who reads Hindi comfortably and has never seen Pala | Checks the Hindi text and voice without farm context |
| P4 | Someone who uses a low-end Android phone on mobile data | Checks speed and layout on a small screen |
| P5 | A developer or a fellow hackathon participant | Checks the Why and Evidence pages the way a judge would |

## Before the session

1. **The live dashboard:** <https://dz6v52gxcvvzetjfi3ckaow7tm0vsyrs.lambda-url.us-east-1.on.aws/>.
   - Until readings have been posted, it shows "waiting for the first reading" with no alert or voice note. Tasks 4 and 6 then cannot be done.
   - Post a simulated night first ([DEPLOYMENT.md](DEPLOYMENT.md#fill-the-live-dashboard-with-a-simulated-night)), or run the local demo (`npm run demo:seed -- --until danger`) and test on that.
   - Note in the results which one you used.
2. **Telegram:** not part of this test. Delivery stays in dry run, so nobody receives a message.
3. **Equipment:** the participant's own phone if they agree. Otherwise yours, with the browser
   history cleared.

## Consent (read it out, in Hindi or English)

> "I am testing a website, not you. It shows a frost warning for potato fields. The weather data
> on it is practice data, not your field. It takes about 10 minutes. I will write down what you do
> and say, but not your name or number. You can stop at any time. Is that all right?"

- Go on only after a clear yes. Record "yes" in the consent column.
- Take no photos, video or audio of the person unless they agree separately.
- Do not collect phone numbers, addresses or names.

## The tasks

Give each task out loud, in the participant's language, and do not help. Note:
- whether they succeeded (yes, partly, no);
- roughly how many seconds it took;
- anything they said that shows confusion.

| # | Ask | Success looks like |
|---|---|---|
| 1 | "Open this link. What is this page telling you about tonight?" | Names the risk level, or says roughly how cold it will get |
| 2 | "Is this real data from a field?" | Notices the SIMULATED badge, or says it is practice data |
| 3 | "Change the page to the other language, then back." | Finds हिन्दी / EN |
| 4 | "If this were your field, what should you do tonight?" | Reads the action, for example light irrigation or smoke (needs an alert) |
| 5 | "Why does the site think this? Find out." | Opens the "अनुमान कैसे बना" (Why) page and points to a reason |
| 6 | "Play the voice message. What did it tell you?" | Repeats the gist of the Hindi voice note (needs an alert) |
| 7 | "Where does the advice come from?" | Finds the cited advisories (ICAR-CRIDA / IMD) on the Why page |

## Then ask

1. "On a scale of 1 to 5, how easy was this to use?"
2. "On a scale of 1 to 5, would you trust this warning enough to act on it?"
3. "What was most confusing?"
4. "Would you want this on your phone in winter? Why or why not?"

## Results

One row per person. Task columns: Y (yes), P (partly), N (no), or "–" if not possible (for
example, no alert on screen).

| P# | Date | Role | Phone / browser | Language | Data shown (live or local demo) | Consent | T1 | T2 | T3 | T4 | T5 | T6 | T7 | Easy (1–5) | Trust (1–5) | Most confusing (their words) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| | | | | | | | | | | | | | | | | |

## After the sessions

- **Problems:** list each problem that two or more people hit, and fix those first. Record each fix in
  [KNOWN_ISSUES.md](../KNOWN_ISSUES.md) or in the commit that makes it.
- **Hindi:** wording problems go to [HINDI_REVIEW.md](HINDI_REVIEW.md) as reported by the
  participant, not as your own correction.
- **Summary:** add a dated summary under this heading, for example "5 sessions, 20–21 Dec 2026: 4 of 5
  noticed the SIMULATED badge without help". Every number must come from the table above.
