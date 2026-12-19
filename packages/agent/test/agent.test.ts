import { describe, expect, it } from 'vitest';
import { loadAdvisories } from '../src/advisories';
import { createModel, runStrandsDraft } from '../src/agent';
import type { AlertDraft } from '../src/draft-schema';
import { ScriptedModel } from '../src/scripted-model';
import { snapshot } from './fixtures';

const table = loadAdvisories();

const draft: AlertDraft = {
  severity: 'DANGER',
  headlineHi: 'आज रात पाला पड़ने का खतरा',
  bodyHi: 'खेत में सबसे कम तापमान लगभग 1.2°C।',
  headlineEn: 'Frost danger tonight',
  bodyEn: 'Lowest temperature about 1.2°C.',
  advisoryIds: ['potato-smoke-light-irrigation-wup'],
  askKvk: false,
};

describe('Strands agent (driven by a deterministic scripted model)', () => {
  it('runs the real agent loop: tool calls, then the structured draft', async () => {
    const model = new ScriptedModel([
      { toolUse: { name: 'get_prediction', input: {} } },
      { toolUse: { name: 'lookup_advisories', input: { risk: 'DANGER' } } },
      { toolUse: { name: 'strands_structured_output', input: draft } },
    ]);
    const result = await runStrandsDraft({ model, snapshot: snapshot(), table, systemPrompt: 'test prompt' });
    expect(result.draft).toEqual(draft);
    expect(result.trace.map((t) => t.tool)).toEqual(['get_prediction', 'lookup_advisories']);
    expect((result.trace[1]!.output as { advisories: { id: string }[] }).advisories[0]!.id).toBe('potato-smoke-light-irrigation-wup');
  });

  it('offers the model exactly the four read-only tools plus the structured-output tool', async () => {
    const model = new ScriptedModel([{ toolUse: { name: 'strands_structured_output', input: draft } }]);
    await runStrandsDraft({ model, snapshot: snapshot(), table, systemPrompt: 'test prompt' });
    expect([...model.offeredTools[0]!].sort()).toEqual(['get_field_state', 'get_forecast_context', 'get_prediction', 'lookup_advisories', 'strands_structured_output']);
  });

  it('throws when the model never produces a valid draft (the caller then uses the template)', async () => {
    const model = new ScriptedModel([{ toolUse: { name: 'strands_structured_output', input: { severity: 'DANGER' } } }]);
    await expect(runStrandsDraft({ model, snapshot: snapshot(), table, systemPrompt: 'p', maxAttempts: 2 })).rejects.toThrow();
  });
});

describe('createModel', () => {
  it('refuses the gemini provider without an API key', async () => {
    await expect(createModel({ provider: 'gemini' })).rejects.toThrow(/GEMINI_API_KEY/);
  });

  it('builds a Gemini model when a key is given (no network call at construction)', async () => {
    const m = await createModel({ provider: 'gemini', geminiApiKey: 'test-key-not-real' });
    expect(m.constructor.name).toBe('GoogleModel');
  });
});
