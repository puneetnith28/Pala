import { describe, expect, it } from 'vitest';
import { AdvisoryTableSchema, loadAdvisories, lookupAdvisories, parseAdvisoryTable } from '../src/advisories';

const table = loadAdvisories();

describe('advisory table', () => {
  it('loads and validates the committed table', () => {
    expect(table.length).toBeGreaterThanOrEqual(4);
  });

  it('has at least three entries whose quote was matched in the source', () => {
    expect(table.filter((a) => a.verification.quoteMatched).length).toBeGreaterThanOrEqual(3);
  });

  it('marks every entry as not yet human-reviewed until a person signs it off', () => {
    expect(table.every((a) => a.verification.humanReviewed === false)).toBe(true);
  });

  it('rejects an entry without a source, a non-Devanagari Hindi line, and duplicate ids', () => {
    const good = JSON.parse(JSON.stringify({ version: 'x', advisories: [table[0]] }));
    const { source: _source, ...noSource } = good.advisories[0];
    expect(AdvisoryTableSchema.safeParse({ version: 'x', advisories: [noSource] }).success).toBe(false);
    expect(AdvisoryTableSchema.safeParse({ version: 'x', advisories: [{ ...good.advisories[0], actionHi: 'light irrigation please' }] }).success).toBe(false);
    expect(() => parseAdvisoryTable({ version: 'x', advisories: [good.advisories[0], good.advisories[0]] })).toThrow(/unique/);
  });
});

describe('lookupAdvisories', () => {
  it('returns the Western Uttar Pradesh potato advice for DANGER', () => {
    const hits = lookupAdvisories(table, { crop: 'potato', risk: 'DANGER', region: 'Western Uttar Pradesh' });
    expect(hits.map((a) => a.id)).toEqual(['potato-smoke-light-irrigation-wup']);
  });

  it('never serves another region’s advice (Jharkhand potato advice is not returned for Uttar Pradesh)', () => {
    const hits = lookupAdvisories(table, { crop: 'potato', risk: 'DANGER', region: 'Western Uttar Pradesh' });
    expect(hits.some((a) => a.region === 'Jharkhand')).toBe(false);
  });

  it('returns nothing for GREEN nights, unknown crops and unknown regions', () => {
    expect(lookupAdvisories(table, { crop: 'potato', risk: 'GREEN', region: 'Western Uttar Pradesh' })).toEqual([]);
    expect(lookupAdvisories(table, { crop: 'mango', risk: 'DANGER', region: 'Western Uttar Pradesh' })).toEqual([]);
    expect(lookupAdvisories(table, { crop: 'potato', risk: 'DANGER', region: 'Kerala' })).toEqual([]);
  });
});
