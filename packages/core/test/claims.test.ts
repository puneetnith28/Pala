import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Guards the claim register: every figure quoted in docs/CLAIMS.md must match the generated
 * evidence. If the evidence is regenerated and a number moves, this test fails until CLAIMS.md
 * is updated.
 */
const root = (p: string) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));
const claims = readFileSync(root('docs/CLAIMS.md'), 'utf8');
const summary = JSON.parse(readFileSync(root('docs/evidence/summary.json'), 'utf8'));
const backtest = readFileSync(root('docs/evidence/backtest.md'), 'utf8');

type SkillRow = { cutoffH: number; n: number; maeModelC: number; skill: number };
const at = (rows: SkillRow[], h: number) => rows.find((r) => r.cutoffH === h)!;
const pct = (v: number) => `${Math.round(v * 100)}%`;

describe('claim register matches the evidence', () => {
  const day = summary.skillVsForecastDayAhead as SkillRow[];

  it('quotes the day-ahead MAE at sunset and at 12 h', () => {
    expect(claims).toContain(`${at(day, 0).maeModelC.toFixed(2)} °C at sunset`);
    expect(claims).toContain(`${at(day, 12).maeModelC.toFixed(2)} °C twelve hours later`);
  });

  it('quotes the day-ahead skill at sunset and at 12 h, with the paired night count', () => {
    expect(claims).toContain(`${pct(at(day, 0).skill)} lower at sunset`);
    expect(claims).toContain(`${pct(at(day, 12).skill)} lower by the end of the night`);
    expect(claims).toContain(`(${at(day, 0).n})`);
  });

  it('quotes the overall band coverage and the worst colder-than-band rate', () => {
    const cov = summary.coverageByHour as { covered: number; n: number; belowRate: number }[];
    const overall = cov.reduce((s, r) => s + r.covered, 0) / cov.reduce((s, r) => s + r.n, 0);
    expect(claims).toContain(`${pct(overall)} overall`);
    expect(claims).toContain(`at most ${pct(Math.max(...cov.map((r) => r.belowRate)))}`);
  });

  it('quotes the dew-point ablation exactly as generated', () => {
    const full = /\| Full \| [^|]+\| ([\d.]+) \|/.exec(backtest)![1];
    const noDew = /\| Without dew point \| [^|]+\| ([\d.]+) \|/.exec(backtest)![1];
    expect(claims).toContain(`from ${full} °C to ${noDew} °C`);
  });

  it('states the test-night count and keeps frost detection banned while there are no events', () => {
    expect(claims).toContain(`${summary.testNights} nights`);
    expect(summary.eventsAtOrBelow['2']).toBe(0);
    expect(claims).toMatch(/Detects frost.*Zero nights at or below 2 °C/);
  });

  it('names the evidence revision it was written against', () => {
    expect(claims).toContain(`revision \`${summary.gitRevision}\``);
  });
});

describe('public documents quote only registered figures', () => {
  /** Figures with a unit (°C or %) in a passage, for example "1.16 °C" or "61%". */
  const figures = (text: string) => [...text.matchAll(/\d+(?:\.\d+)?\s?(?:°C|%)/g)].map((m) => m[0].replace(/\s/, ' '));
  const section = (doc: string, heading: string) => {
    const start = doc.indexOf(`## ${heading}`);
    if (start < 0) throw new Error(`missing section ${heading}`);
    const end = doc.indexOf('\n## ', start + 3);
    return doc.slice(start, end < 0 ? undefined : end);
  };

  it('every performance figure in the writeup evidence section is in the claim register', () => {
    const evidence = section(readFileSync(root('docs/WRITEUP.md'), 'utf8'), 'Evidence');
    const quoted = figures(evidence);
    expect(quoted.length).toBeGreaterThan(3);
    for (const f of quoted) expect(claims, f).toContain(f);
  });

  it('every performance figure in the README problem section is in the claim register', () => {
    const readme = section(readFileSync(root('README.md'), 'utf8'), 'The problem');
    // Only the bullet list quotes performance; the paragraph above it describes the problem.
    const bullets = readme.split('\n').filter((l) => l.startsWith('- ')).join('\n');
    const quoted = figures(bullets);
    expect(quoted.length).toBeGreaterThan(3);
    for (const f of quoted) expect(claims, f).toContain(f);
  });
});
