import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EvidenceSummarySchema, evidenceHighlights, evidenceRows } from '../src/lib/evidence';

const summary = EvidenceSummarySchema.parse(JSON.parse(readFileSync(new URL('../../../docs/evidence/summary.json', import.meta.url), 'utf8')));

describe('evidence view model (generated numbers only)', () => {
  it('parses the generated summary', () => {
    expect(summary.testNights).toBeGreaterThan(0);
    expect(evidenceRows(summary)).toHaveLength(summary.skillVsForecastDayAhead.length);
  });

  it('matches the figures allowed by the claim register', () => {
    const h = evidenceHighlights(summary);
    // CLAIMS.md: error falls from 1.16 C at sunset to 0.57 C twelve hours later.
    expect(h.first.pala.toFixed(2)).toBe('1.16');
    expect(h.last.pala.toFixed(2)).toBe('0.57');
    // CLAIMS.md: 20% lower at sunset, 61% lower by the end of the night, on 250 paired nights.
    expect(h.first.skillPct).toBe(20);
    expect(h.last.skillPct).toBe(61);
    expect(h.first.n).toBe(250);
    // CLAIMS.md: only pulls ahead of the stitched forecast after about seven hours.
    expect(h.aheadOfStitchedFromH).toBe(7);
    // CLAIMS.md: at most 7% colder than the band.
    expect(h.maxColderPct).toBeLessThanOrEqual(7);
  });

  it('reports frost-event counts, including zeros', () => {
    expect(evidenceHighlights(summary).events).toEqual([
      { thresholdC: 0, nights: 0 },
      { thresholdC: 2, nights: 0 },
      { thresholdC: 4, nights: 1 },
    ]);
  });

  it('finds no lead over the stitched forecast when it never stays ahead', () => {
    const worse = { ...summary, skillVsForecastStitched: summary.skillVsForecastStitched.map((r) => ({ ...r, skill: -0.1 })) };
    expect(evidenceHighlights(worse).aheadOfStitchedFromH).toBeUndefined();
  });
});
