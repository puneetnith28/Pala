import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { COPY, copyRows, fill, formatTemp, formatTime, headline } from '../src/copy';

const DEVANAGARI = /[\u0900-\u097F]/;
const review = readFileSync(fileURLToPath(new URL('../../../docs/HINDI_REVIEW.md', import.meta.url)), 'utf8');

describe('copy deck', () => {
  it('has Hindi in Devanagari and English for every entry', () => {
    for (const row of copyRows()) {
      expect(DEVANAGARI.test(row.hi), row.key).toBe(true);
      expect(row.en.length, row.key).toBeGreaterThan(3);
    }
  });

  it('uses पाला for frost in the frost headlines', () => {
    expect(headline('DANGER', 'hi')).toContain('पाला');
    expect(headline('WATCH', 'hi')).toContain('पाले');
  });

  it('lists every copy key in the Hindi review record', () => {
    for (const row of copyRows()) expect(review, row.key).toContain(`\`${row.key}\``);
  });
});

describe('formatting', () => {
  it('formats temperatures to one decimal without a negative zero', () => {
    expect(formatTemp(0.04)).toBe('0.0');
    expect(formatTemp(-0.04)).toBe('0.0');
    expect(formatTemp(-1.25)).toBe('-1.2');
    expect(formatTemp(3.96)).toBe('4.0');
  });

  it('formats IST times with the Hindi time-of-day word', () => {
    expect(formatTime('2026-12-20T00:10:00Z', 'hi')).toBe('सुबह 5:40');
    expect(formatTime('2026-12-19T16:30:00Z', 'hi')).toBe('रात 10:00');
    expect(formatTime('2026-12-19T12:00:00Z', 'hi')).toBe('शाम 5:30');
    expect(formatTime('2026-12-20T00:10:00Z', 'en')).toBe('5:40 AM');
  });

  it('fills templates and refuses missing values', () => {
    expect(fill(COPY.minimumLine.en, { min: '1.0', low: '0.0', high: '2.0', time: '5:40 AM' })).toContain('about 1.0°C');
    expect(() => fill(COPY.minimumLine.en, { min: '1.0' })).toThrow(/missing copy value/);
  });
});
