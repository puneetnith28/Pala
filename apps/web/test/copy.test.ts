import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COPY } from '../src/lib/copy';

describe('dashboard copy', () => {
  it('has Devanagari Hindi and English for every label', () => {
    for (const [key, v] of Object.entries(COPY)) {
      expect(v.hi, key).toMatch(/[\u0900-\u097F]/);
      expect(v.en.length, key).toBeGreaterThan(0);
    }
  });

  it('lists every Hindi label in the review record (run scripts/sync-hindi-review.ts)', () => {
    const review = readFileSync(new URL('../../../docs/HINDI_REVIEW.md', import.meta.url), 'utf8');
    for (const [key, v] of Object.entries(COPY)) {
      expect(review, key).toContain(`| \`${key}\` | ${v.hi} |`);
    }
  });
});
