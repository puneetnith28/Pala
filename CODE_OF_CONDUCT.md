# Code of Conduct

Pala is a frost alert for potato farmers in Uttar Pradesh. The people it is built for may never
read this repository, but they will act on what it sends them at three in the morning. We ask
everyone who takes part to treat each other, and the farmers, with the same care.

This code is adapted from the [Contributor Covenant](https://www.contributor-covenant.org/),
version 2.1. Pala adds two sections of its own: [honesty](#honesty-in-claims-and-data) and
[farmer safety and language](#farmer-safety-and-language).

## Our pledge

We, as members, contributors and maintainers, pledge to make taking part in Pala a
harassment-free experience for everyone. This holds regardless of:
- age, body size, or disability, visible or invisible;
- ethnicity, caste, religion or regional origin;
- sex characteristics, gender identity and expression, or sexual identity and orientation;
- level of experience, education, or socio-economic status;
- nationality, personal appearance, or language, including how well someone writes English or
  Hindi.

We pledge to act and interact in ways that build an open, welcoming, diverse, inclusive and
healthy community.

## Our standards

Examples of behaviour that build a positive environment:

- Showing empathy and kindness towards other people.
- Respecting different opinions, viewpoints and experiences, including those of farmers,
  agronomists and field workers who are not software people.
- Giving and gracefully accepting constructive feedback.
- Taking responsibility for our mistakes, apologising to those affected, and learning from them.
- Focusing on what is best for the community and for the people who rely on the alerts, not just
  for ourselves.
- Explaining things plainly, in English or Hindi, without assuming background knowledge.

Examples of unacceptable behaviour:

- Sexualised language or imagery, and sexual attention or advances of any kind.
- Trolling, insulting or derogatory comments, and personal or political attacks.
- Slurs or jokes about caste, religion, region, rural life, or language.
- Public or private harassment.
- Publishing others' private information without their explicit permission. This covers
  addresses, phone numbers, Telegram chat ids, field locations and farmers' names.
- Other conduct that could reasonably be considered inappropriate in a professional setting.

## Honesty in claims and data

Pala's value depends on people being able to trust what it says. In this project the following
also count as breaches of this code, not only as code-review problems:

- **Fabrication.** Fabricating or knowingly misrepresenting results:
  - test results, backtest figures, field readings or user feedback;
  - Hindi reviews, or the reviewers' names and dates.
- **Mislabelled data.** Presenting simulated or replayed data as a live sensor reading, or
  removing the SIMULATED or REPLAY badge that says what it is (see
  [docs/PROVENANCE.md](docs/PROVENANCE.md)).
- **Unsupported claims.** Claiming in documents, demos, narration or posts that something is
  deployed, live, tested or accurate when the evidence does not show it (see
  [docs/CLAIMS.md](docs/CLAIMS.md)).

An honest mistake is not a breach. Say what happened, and it gets corrected like any other bug.

## Farmer safety and language

- **Dismissive talk about who the alerts serve.** Mocking or dismissing the farmers Pala is for,
  or the languages they speak.
- **Unsafe advice.** Pushing advice into alerts that does not come from a cited advisory
  (ICAR-CRIDA, IMD). Telling contributors to bypass the cited advisory table or the safety checks
  in [docs/AGENT_SAFETY.md](docs/AGENT_SAFETY.md).
- **Unsolicited messages.** Sending real Telegram messages to people who did not ask for them, or
  using the bot to spam, test on, or contact anyone without consent.

## Scope

This code applies in every project space:
- the repository: issues, pull requests, reviews, commits and discussions;
- the Telegram bot and any chat about Pala;
- any space where someone represents the project in public, such as a demo, a hackathon
  presentation, a social media post or a field visit.

## Reporting

If you experience or witness unacceptable behaviour, please report it.

- **To make a report**, open an issue titled **"Conduct report: please contact me privately"**.
  Do not include any details in it. The maintainer,
  [@puneetnith28](https://github.com/puneetnith28), will reach you privately and then close the
  issue.
- **If the report is about the maintainer**, say so in the title, and the report will be handled
  by someone they have not chosen.
- **Security problems are not conduct reports.** Exposed keys, tokens or personal data go to the
  maintainer the same private way. Never post them in a public issue (see
  [CONTRIBUTING.md](CONTRIBUTING.md#security-and-secrets)).

The maintainer will:
- acknowledge a report within **7 days**;
- keep the reporter's identity and the details private, sharing them only with the people needed
  to handle it;
- not retaliate against anyone who reports in good faith.

## Enforcement responsibilities

Maintainers are responsible for clarifying and enforcing these standards. They will take fair,
appropriate corrective action in response to any behaviour they find inappropriate, threatening,
offensive or harmful.

Maintainers may remove, edit or reject comments, commits, code, wiki edits, issues and other
contributions that do not align with this code. When they do, they will explain the reason where
appropriate.

## Enforcement guidelines

Maintainers will follow these guidelines in deciding the consequences of any action they judge to
breach this code.

### 1. Correction

**Community impact:** Inappropriate language or other behaviour that is unprofessional or
unwelcome. An honest but uncorrected overclaim, such as a missing SIMULATED badge.

**Consequence:**
- A private, written warning that explains the problem and why it was inappropriate.
- A public apology may be requested.
- For claims and data, the correction itself: the badge restored, the claim reworded, the figure
  removed.

### 2. Warning

**Community impact:** A breach through a single incident or a series of actions.

**Consequence:**
- A warning, with consequences for continued behaviour.
- For a set period, no interaction with the people involved, including unsolicited interaction
  with those enforcing this code. This includes avoiding interactions in community spaces as well
  as in external channels such as social media.
- Breaking these terms may lead to a temporary or permanent ban.

### 3. Temporary ban

**Community impact:** A serious breach, including sustained inappropriate behaviour, or knowingly
publishing fabricated results or mislabelled data.

**Consequence:**
- A temporary ban from any interaction or public communication with the community for a set
  period. During that time, no public or private interaction with the people involved is allowed,
  including unsolicited interaction with those enforcing this code.
- Contributions that carried fabricated material are reverted.
- Breaking these terms may lead to a permanent ban.

### 4. Permanent ban

**Community impact:** A pattern of breaches, or any of the following:
- harassment of a person;
- aggression towards or disparagement of groups of people;
- deliberately putting farmers at risk through false or unsafe alerts;
- sending unsolicited messages through the bot.

**Consequence:** A permanent ban from any public interaction within the community.

## Attribution

This Code of Conduct is adapted from the [Contributor Covenant](https://www.contributor-covenant.org),
version 2.1, available at
<https://www.contributor-covenant.org/version/2/1/code_of_conduct.html>, which is licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The enforcement guidelines were
inspired by [Mozilla's code of conduct enforcement ladder](https://github.com/mozilla/diversity).
The sections on honesty, farmer safety and language are Pala's own additions.

For answers to common questions about this code, see the FAQ at
<https://www.contributor-covenant.org/faq>.
