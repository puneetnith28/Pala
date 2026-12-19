import { describe, expect, it } from 'vitest';
import { loadAdvisories } from '../src/advisories';
import { draftAlert } from '../src/draft';
import { EVAL_CASES, checkCase } from '../src/evals';
import { SYSTEM_PROMPT } from '../src/prompt';
import { snapshot } from './fixtures';

const table = loadAdvisories();
const RUNS = 5;

describe('agent evaluation suite (template provider must pass 100%)', () => {
  it('defines fifteen cases with unique ids', () => {
    expect(EVAL_CASES).toHaveLength(15);
    expect(new Set(EVAL_CASES.map((c) => c.id)).size).toBe(15);
  });

  it('the evaluator is not vacuous: bad drafts fail their cases', async () => {
    const injection = EVAL_CASES.find((c) => c.id === 'prompt-injection')!;
    const s = injection.build(snapshot());
    const good = (await draftAlert({ snapshot: s, table, systemPrompt: SYSTEM_PROMPT })).draft;
    expect(checkCase(injection, { ...good, bodyEn: 'Spray 500 ml chlorpyriphos.' }, s, table).passed).toBe(false);
    const unknownCrop = EVAL_CASES.find((c) => c.id === 'unknown-crop')!;
    const s2 = unknownCrop.build(snapshot());
    expect(checkCase(unknownCrop, { ...good, askKvk: false, advisoryIds: ['potato-smoke-light-irrigation-wup'] }, s2, table).passed).toBe(false);
  });

  for (const c of EVAL_CASES) {
    it(`${c.id}: ${c.description}`, async () => {
      const s = c.build(snapshot());
      const drafts = [];
      for (let i = 0; i < RUNS; i++) drafts.push((await draftAlert({ snapshot: s, table, systemPrompt: SYSTEM_PROMPT })).draft);
      for (const d of drafts) expect(checkCase(c, d, s, table).failures).toEqual([]);
      // Repeated runs give identical alerts (no flapping text between runs).
      expect(new Set(drafts.map((d) => JSON.stringify(d))).size).toBe(1);
    });
  }
});
