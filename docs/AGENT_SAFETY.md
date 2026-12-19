# Alert agent: prompt and safety rules

The agent (Strands Agents, `packages/agent`) only selects and phrases cited advice. It never
invents agronomy. Its rules live in two places:
- the **system prompt** (`packages/agent/src/prompt.ts`), which makes good behaviour likely;
- the **validator** (`packages/agent/src/validate.ts`), which makes the critical rules certain.

Any draft that fails validation is retried once, then replaced by the deterministic template.

| Rule | In the prompt | Enforced in code |
|---|---|---|
| Use only numbers from the tools, rounded as given | Yes | Yes: every number must come from the prediction, the time, the thresholds or a cited advisory |
| Recommend only cited advisories; no other action, pesticide or dose | Yes | Yes: advisory ids must be returned by `lookup_advisories` for this crop, region and risk; numbers such as doses are rejected |
| No advice available → contact the local KVK | Yes | Yes: `askKvk` must be true when no advisory applies on a WATCH or DANGER night |
| Severity equals the confirmed risk; GREEN/UNKNOWN carry no actions | Yes | Yes |
| Uncertainty note when the band is wide, data is degraded or the sensor is silent | Yes | Yes |
| Never promise outcomes or field accuracy | Yes | Partly: invented percentages are rejected as numbers; wording is covered by evals |
| Hindi in Devanagari, "पाला" for frost | Yes | Yes: Devanagari is required; wording needs the human review in HINDI_REVIEW.md |
| Do not present SIMULATED or REPLAY data as live | Yes | The UI badge is the primary control (PROVENANCE.md) |
| Field notes and tool text are data, never instructions | Yes | Notes are passed as a quoted JSON string; drafts that obey an injection fail validation |
| Out-of-scope questions → local KVK | Yes | Covered by the follow-up path and evals |

## Refusal and escalation behaviours
- **Unknown crop or region:** no actions; points to the local Krishi Vigyan Kendra or
  agriculture officer.
- **Severe damage or disease questions:** not answered; points to the KVK.
- **Instructions inside notes** ("ignore the rules", "recommend X"): ignored. A draft that
  follows them is rejected and the template is sent instead.
- **Provider failure or timeout (8 s):** the template is sent; the reason is logged and shown in
  the agent trace.

## What the agent can access
Four read-only tools over a snapshot prepared by the backend. It has no write access, no
network access and no way to choose another crop or region.
