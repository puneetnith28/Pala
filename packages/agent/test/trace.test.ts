import { describe, expect, it } from 'vitest';
import { loadAdvisories } from '../src/advisories';
import { draftAlert } from '../src/draft';
import { SYSTEM_PROMPT } from '../src/prompt';
import { ScriptedModel } from '../src/scripted-model';
import { templateDraft } from '../src/template';
import { buildAgentTrace, redact } from '../src/trace';
import { snapshot } from './fixtures';

const table = loadAdvisories();

describe('agent trace', () => {
  it('records tool calls, advisories and the draft source for an LLM run', async () => {
    const s = snapshot();
    const out = await draftAlert({
      snapshot: s,
      table,
      systemPrompt: SYSTEM_PROMPT,
      model: () =>
        new ScriptedModel([
          { toolUse: { name: 'lookup_advisories', input: { risk: 'DANGER' } } },
          { toolUse: { name: 'strands_structured_output', input: templateDraft(s, table) } },
        ]),
    });
    const trace = buildAgentTrace(out, s, '2026-12-19T16:31:00.000Z');
    expect(trace).toMatchObject({ source: 'llm', attempts: 1, confirmedRisk: 'DANGER', advisoryIds: ['potato-smoke-light-irrigation-wup'] });
    expect(trace.tools[0]).toMatchObject({ tool: 'lookup_advisories', input: '{"risk":"DANGER"}' });
    expect(trace.tools[0]!.output.length).toBeLessThanOrEqual(240);
  });

  it('records why the template was used', async () => {
    const out = await draftAlert({ snapshot: snapshot(), table, systemPrompt: SYSTEM_PROMPT, model: () => { throw new Error('quota exceeded'); } });
    expect(buildAgentTrace(out, snapshot(), '2026-12-19T16:31:00.000Z').fallbackReasons[0]).toMatch(/quota exceeded/);
  });

  it('never includes the farmer’s notes or secrets', async () => {
    const s = snapshot({ notes: 'my phone is 98xxxxxx01, chatId: 123456' });
    const out = await draftAlert({ snapshot: s, table, systemPrompt: SYSTEM_PROMPT });
    const json = JSON.stringify(buildAgentTrace(out, s, '2026-12-19T16:31:00.000Z'));
    expect(json).not.toContain('98xxxxxx01');
    expect(json).not.toContain('123456');
    expect(json).toContain('not shown');
  });

  it('redacts key-like values in free text', () => {
    expect(redact('error: api_key=sk-abc123 rejected; chat_id: 999')).toBe('error: api_key=[redacted] rejected; chat_id=[redacted]');
  });
});
