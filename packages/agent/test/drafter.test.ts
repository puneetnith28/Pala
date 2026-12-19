import { describe, expect, it } from 'vitest';
import type { RiskLevel } from '@pala/core';
import { loadAdvisories } from '../src/advisories';
import { createAlertDrafter, draftCacheKey } from '../src/drafter';
import { SYSTEM_PROMPT } from '../src/prompt';
import { ScriptedModel } from '../src/scripted-model';
import { templateDraft } from '../src/template';
import { prediction, snapshot } from './fixtures';

const table = loadAdvisories();

/** A simulated night: 27 runs (every 30 min), cooling through GREEN -> WATCH -> DANGER. */
function nightSnapshots() {
  return Array.from({ length: 27 }, (_, i) => {
    const minC = Math.round((7 - i * 0.25) * 10) / 10;
    const risk: RiskLevel = minC <= 2 ? 'DANGER' : minC <= 4 ? 'WATCH' : 'GREEN';
    return snapshot({ confirmedRisk: risk, prediction: prediction({ risk, predictedMinC: minC, bandLowC: minC - 1, bandHighC: minC + 1 }) });
  });
}

describe('alert drafter cost control', () => {
  it('calls the LLM fewer than five times in a simulated night of 27 runs', async () => {
    let modelBuilds = 0;
    const drafter = createAlertDrafter({
      table,
      systemPrompt: SYSTEM_PROMPT,
      model: () => {
        modelBuilds++;
        return new ScriptedModel([{ toolUse: { name: 'strands_structured_output', input: { severity: 'GREEN' } } }]);
      },
    });
    for (const s of nightSnapshots()) await drafter.draft(s);
    expect(drafter.stats().llmCalls).toBe(3); // one per confirmed state: GREEN, WATCH, DANGER
    expect(drafter.stats().llmCalls).toBeLessThan(5);
    expect(modelBuilds).toBeLessThanOrEqual(3 * 2); // at most one retry per call
  });

  it('reuses the cached draft for identical runs and redrafts when the numbers move', async () => {
    const drafter = createAlertDrafter({ table, systemPrompt: SYSTEM_PROMPT });
    const a = await drafter.draft(snapshot());
    const b = await drafter.draft(snapshot());
    expect(b.cached).toBe(true);
    expect(b.draft).toEqual(a.draft);
    const colder = snapshot({ prediction: prediction({ predictedMinC: 0.4, bandLowC: -0.6, bandHighC: 1.4 }) });
    const c = await drafter.draft(colder);
    expect(c.cached).toBe(false);
    expect(c.draft.bodyEn).toContain('0.4°C');
    expect(c.draft).toEqual(templateDraft(colder, table));
  });

  it('cache keys include the rounded minimum so cached alerts never show stale numbers', () => {
    expect(draftCacheKey(snapshot())).not.toBe(draftCacheKey(snapshot({ prediction: prediction({ predictedMinC: 2.4 }) })));
    expect(draftCacheKey(snapshot())).toBe(draftCacheKey(snapshot({ prediction: prediction({ predictedMinC: 1.1 }) })));
  });

  it('starts fresh after reset (a new night)', async () => {
    const drafter = createAlertDrafter({ table, systemPrompt: SYSTEM_PROMPT });
    await drafter.draft(snapshot());
    drafter.reset();
    expect((await drafter.draft(snapshot())).cached).toBe(false);
  });
});
