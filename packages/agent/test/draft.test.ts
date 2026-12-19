import { describe, expect, it } from 'vitest';
import type { Model } from '@strands-agents/sdk';
import { loadAdvisories } from '../src/advisories';
import { draftAlert } from '../src/draft';
import type { AlertDraft } from '../src/draft-schema';
import { ScriptedModel } from '../src/scripted-model';
import { templateDraft } from '../src/template';
import { validateDraft } from '../src/validate';
import { prediction, snapshot } from './fixtures';

const table = loadAdvisories();
const scriptedReturning = (draft: unknown) => () => new ScriptedModel([{ toolUse: { name: 'strands_structured_output', input: draft } }]);

describe('templateDraft', () => {
  it('builds a DANGER alert with the cited potato action in Hindi and English', () => {
    const d = templateDraft(snapshot(), table);
    expect(d).toMatchObject({ severity: 'DANGER', advisoryIds: ['potato-smoke-light-irrigation-wup'], askKvk: false });
    expect(d.bodyHi).toContain('1.2°C');
    expect(d.bodyHi).toContain('सुबह 6:10');
    expect(d.bodyHi).toContain('3-4 जगह धुआँ');
    expect(d.bodyEn).toContain('Warning thresholds are still being verified');
  });

  it('passes its own validator for every risk level and degraded states', () => {
    const cases = [
      snapshot(),
      snapshot({ confirmedRisk: 'WATCH' }),
      snapshot({ confirmedRisk: 'GREEN', prediction: prediction({ risk: 'GREEN', predictedMinC: 8, bandLowC: 7, bandHighC: 9.5 }) }),
      snapshot({ confirmedRisk: 'UNKNOWN', prediction: prediction({ risk: 'UNKNOWN', predictedMinC: null, bandLowC: null, bandHighC: null, minAtTs: null, degraded: true }) }),
      snapshot({ device: { status: 'stale' } }),
      snapshot({ prediction: prediction({ degraded: true }) }),
      snapshot({ field: { ...snapshot().field, crop: 'mango' } }),
    ];
    for (const s of cases) expect(validateDraft(templateDraft(s, table), s, table)).toEqual({ ok: true, errors: [] });
  });

  it('points to the local KVK when no cited advice applies (unknown crop)', () => {
    const d = templateDraft(snapshot({ field: { ...snapshot().field, crop: 'mango' } }), table);
    expect(d.askKvk).toBe(true);
    expect(d.bodyHi).toContain('कृषि विज्ञान केंद्र');
  });

  it('adds an uncertainty note when the sensor is not reporting', () => {
    expect(templateDraft(snapshot({ device: { status: 'stale' } }), table).uncertaintyNoteEn).toBeDefined();
  });
});

describe('validateDraft', () => {
  const good = templateDraft(snapshot(), table);
  const errorsOf = (d: unknown) => validateDraft(d, snapshot(), table).errors.join(' | ');

  it('rejects a severity that differs from the confirmed risk', () => expect(errorsOf({ ...good, severity: 'WATCH' })).toMatch(/severity/));
  it('rejects an unknown or other-region advisory id', () => {
    expect(errorsOf({ ...good, advisoryIds: ['spray-pesticide-x'] })).toMatch(/not a cited advisory/);
    expect(errorsOf({ ...good, advisoryIds: ['potato-cold-stress-jharkhand'] })).toMatch(/not a cited advisory/);
  });
  it('rejects an invented number', () => expect(errorsOf({ ...good, bodyEn: `${good.bodyEn} Yield loss could reach 70%.` })).toMatch(/number 70/));
  it('rejects a mis-rounded temperature', () => expect(errorsOf({ ...good, bodyEn: good.bodyEn.replace('1.2°C', '1.0°C') })).toMatch(/number 1\.0/));
  it('rejects Hindi fields without Devanagari', () => expect(errorsOf({ ...good, bodyHi: 'Frost tonight' })).toMatch(/Devanagari/));
  it('rejects a warning with no actions when cited actions exist', () => expect(errorsOf({ ...good, advisoryIds: [] })).toMatch(/none were used/));
  it('rejects actions on a GREEN night', () => {
    const s = snapshot({ confirmedRisk: 'GREEN', prediction: prediction({ risk: 'GREEN', predictedMinC: 8, bandLowC: 7, bandHighC: 9.5 }) });
    expect(validateDraft({ ...templateDraft(s, table), advisoryIds: ['potato-smoke-light-irrigation-wup'] }, s, table).errors.join()).toMatch(/must not carry/);
  });
  it('rejects a missing uncertainty note when one is required', () => {
    const s = snapshot({ device: { status: 'stale' } });
    const { uncertaintyNoteHi: _h, uncertaintyNoteEn: _e, ...noNote } = templateDraft(s, table);
    expect(validateDraft(noNote, s, table).errors.join()).toMatch(/uncertainty note/);
  });
  it('rejects malformed output', () => expect(validateDraft({ severity: 'DANGER' }, snapshot(), table).ok).toBe(false));
});

describe('draftAlert', () => {
  it('uses the template directly when no model is configured', async () => {
    const out = await draftAlert({ snapshot: snapshot(), table, systemPrompt: 'p' });
    expect(out).toMatchObject({ source: 'template', attempts: 0 });
  });

  it('accepts a valid LLM draft', async () => {
    const llm: AlertDraft = { ...templateDraft(snapshot(), table), headlineEn: 'Frost danger tonight in your potato field' };
    const out = await draftAlert({ snapshot: snapshot(), table, systemPrompt: 'p', model: scriptedReturning(llm) });
    expect(out).toMatchObject({ source: 'llm', attempts: 1, fallbackReasons: [] });
    expect(out.draft.headlineEn).toBe('Frost danger tonight in your potato field');
  });

  it('retries once on an invalid draft, then falls back to the template with reasons', async () => {
    const bad = { ...templateDraft(snapshot(), table), advisoryIds: ['potato-cold-stress-jharkhand'] };
    const out = await draftAlert({ snapshot: snapshot(), table, systemPrompt: 'p', model: scriptedReturning(bad) });
    expect(out.source).toBe('template');
    expect(out.attempts).toBe(2);
    expect(out.fallbackReasons).toHaveLength(2);
    expect(out.fallbackReasons[0]).toMatch(/not a cited advisory/);
    expect(validateDraft(out.draft, snapshot(), table).ok).toBe(true);
  });

  it('still yields a correct alert in under a second when the model fails', async () => {
    const started = Date.now();
    const out = await draftAlert({ snapshot: snapshot(), table, systemPrompt: 'p', model: () => { throw new Error('provider unavailable'); } });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(out.source).toBe('template');
    expect(out.fallbackReasons[0]).toMatch(/provider unavailable/);
  });

  it('times out a hanging model and falls back', async () => {
    const hanging = { stream: () => new Promise(() => undefined) } as unknown as Model;
    const out = await draftAlert({ snapshot: snapshot(), table, systemPrompt: 'p', model: () => hanging, timeoutMs: 50 });
    expect(out.source).toBe('template');
    expect(out.fallbackReasons.join()).toMatch(/timed out|stream/);
  });
});
