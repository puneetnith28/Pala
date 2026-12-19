import { describe, expect, it } from 'vitest';
import { SYSTEM_PROMPT, buildAgentTrace, draftAlert, loadAdvisories } from '@pala/agent';
import { createApp } from '../src/app';
import { createMemoryRepo } from '../src/repo/memory-repo';
import { createMemoryTraceStore } from '../src/services/agent-trace';
import { snapshot } from '../../../packages/agent/test/fixtures';
import { httpEvent, silentLog } from './helpers';

describe('GET /agent/trace/latest', () => {
  const traceStore = createMemoryTraceStore();
  const app = createApp({ repo: createMemoryRepo(), deviceKeys: new Map(), defaultFieldId: 'field-1', now: () => new Date(), log: silentLog, traceStore });

  it('returns 404 before any alert has been drafted', async () => {
    expect((await app(httpEvent('GET', '/agent/trace/latest'))).statusCode).toBe(404);
  });

  it('serves the latest redacted trace for the dashboard', async () => {
    const s = snapshot();
    const out = await draftAlert({ snapshot: s, table: loadAdvisories(), systemPrompt: SYSTEM_PROMPT });
    traceStore.put(buildAgentTrace(out, s, '2026-12-19T16:31:00.000Z'));
    const res = await app(httpEvent('GET', '/agent/trace/latest', { query: { fieldId: 'field-1' } }));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toMatchObject({ fieldId: 'field-1', source: 'template', advisoryIds: ['potato-smoke-light-irrigation-wup'] });
  });

  it('validates the fieldId query', async () => {
    expect((await app(httpEvent('GET', '/agent/trace/latest', { query: { fieldId: 'BAD ID' } }))).statusCode).toBe(400);
  });
});
