import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SYSTEM_PROMPT, createAlertDrafter, loadAdvisories } from '@pala/agent';
import { type Prediction, createLogger, thresholdsFor } from '@pala/core';
import { createAudioCache, createDryRunSender, createPlaceholderSynthesizer } from '@pala/delivery';
import { createMemoryRepo } from '../src/repo/memory-repo';
import type { Repo } from '../src/repo/repo';
import { type AlertingDeps, alertClaimKey, runAlerting } from '../src/services/alerting';

const table = loadAdvisories();

/** One "container": its own sender, drafter and cache, sharing only the table (repo) with others. */
function container(repo: Repo) {
  const sender = createDryRunSender();
  const deps: AlertingDeps = {
    repo,
    log: createLogger({ component: 't', sink: () => undefined }),
    field: { fieldId: 'field-1', siteName: 'Farrukhabad, Uttar Pradesh', crop: 'potato', advisoryRegion: 'Western Uttar Pradesh' },
    dataMode: 'simulated',
    deviceId: 'sim-farrukhabad',
    thresholds: thresholdsFor('potato'),
    table,
    drafter: createAlertDrafter({ table, systemPrompt: SYSTEM_PROMPT }),
    sender,
    synth: createPlaceholderSynthesizer(),
    cache: createAudioCache(mkdtempSync(join(tmpdir(), 'pala-dedup-'))),
    now: () => new Date('2026-12-19T14:30:00Z'),
  };
  return { deps, sender };
}

const prediction = (predictedAtTs: string, risk: Prediction['risk'], predictedMinC: number): Prediction => ({
  fieldId: 'field-1',
  predictedAtTs,
  predictedMinC,
  bandLowC: predictedMinC - 1,
  bandHighC: predictedMinC + 1,
  minAtTs: '2026-12-20T00:30:00.000Z',
  modelId: 'M2',
  risk,
  reasons: ['test'],
  degraded: false,
  inputsHash: 'abcdef0123456789',
  inputs: { readingCount: 10, hoursSinceSunset: 2, forecastAvailable: true, sunsetTs: '2026-12-19T12:00:00.000Z', sunriseTs: '2026-12-20T01:40:00.000Z' },
});

describe('alert de-duplication across overlapping runs', () => {
  it('sends one alert when two containers decide the same alert at the same moment', async () => {
    const repo = createMemoryRepo();
    const a = container(repo);
    const b = container(repo);

    const [ra, rb] = await Promise.all([
      runAlerting(a.deps, { prediction: prediction('2026-12-19T14:30:00.000Z', 'WATCH', 1.5), confirmedRisk: 'WATCH', evening: '2026-12-19' }),
      runAlerting(b.deps, { prediction: prediction('2026-12-19T14:30:04.000Z', 'WATCH', 1.5), confirmedRisk: 'WATCH', evening: '2026-12-19' }),
    ]);

    expect([ra.sent, rb.sent].sort()).toEqual([false, true]);
    const loser = ra.sent ? rb : ra;
    expect(loser).toEqual({ sent: false, reason: 'duplicate: another run already sent this alert' });
    // Exactly one container delivered anything, and exactly one alert is stored.
    expect(a.sender.records.length + b.sender.records.length).toBe(2); // text + voice, once
    expect(await repo.listAlerts('field-1', 10)).toHaveLength(1);
  });

  it('still sends a later, different message the same night (an escalation)', async () => {
    const repo = createMemoryRepo();
    const { deps, sender } = container(repo);
    const first = await runAlerting(deps, { prediction: prediction('2026-12-19T14:30:00.000Z', 'WATCH', 1.5), confirmedRisk: 'WATCH', evening: '2026-12-19' });
    const later = await runAlerting(deps, { prediction: prediction('2026-12-19T16:30:00.000Z', 'DANGER', -1.5), confirmedRisk: 'DANGER', evening: '2026-12-19' });
    expect(first).toMatchObject({ sent: true, kind: 'alert' });
    expect(later).toMatchObject({ sent: true, kind: 'escalation' });
    expect(sender.records.filter((r) => r.channel === 'text')).toHaveLength(2);
  });

  it('gives the claim back when the alert could not be recorded, so a retry in the same window sends it', async () => {
    const inner = createMemoryRepo();
    let failNext = true;
    const repo: Repo = {
      ...inner,
      putAlert: async (alert) => {
        if (failNext) {
          failNext = false;
          throw new Error('table unavailable');
        }
        return inner.putAlert(alert);
      },
    };
    const { deps } = container(repo);
    const input = { prediction: prediction('2026-12-19T14:30:00.000Z', 'WATCH', 1.5), confirmedRisk: 'WATCH' as const, evening: '2026-12-19' };
    await expect(runAlerting(deps, input)).rejects.toThrow('table unavailable');
    const retry = await runAlerting(deps, { ...input, prediction: prediction('2026-12-19T14:31:00.000Z', 'WATCH', 1.5) });
    expect(retry).toMatchObject({ sent: true, kind: 'alert' });
    expect(await inner.listAlerts('field-1', 10)).toHaveLength(1);
  });

  it('keys a claim by night, kind, level and a 10-minute window', () => {
    expect(alertClaimKey('2026-12-19', 'alert', 'WATCH', '2026-12-19T14:30:00.000Z')).toBe(alertClaimKey('2026-12-19', 'alert', 'WATCH', '2026-12-19T14:39:59.999Z'));
    expect(alertClaimKey('2026-12-19', 'alert', 'WATCH', '2026-12-19T14:30:00.000Z')).not.toBe(alertClaimKey('2026-12-19', 'alert', 'WATCH', '2026-12-19T14:40:00.000Z'));
    expect(alertClaimKey('2026-12-19', 'alert', 'WATCH', '2026-12-19T14:30:00.000Z')).not.toBe(alertClaimKey('2026-12-19', 'escalation', 'DANGER', '2026-12-19T14:30:00.000Z'));
  });
});
