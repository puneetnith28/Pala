import { describe, expect, it } from 'vitest';
import { CropThresholdSchema, DEFAULT_THRESHOLDS, classifyRiskInstant, thresholdsFor } from '../src/model/thresholds';

const potato = thresholdsFor('potato');

describe('thresholds', () => {
  it('ships potato placeholders that are explicitly unverified', () => {
    expect(potato).toMatchObject({ watchC: 4, dangerC: 2, verified: false });
    expect(potato.source).toMatch(/UNVERIFIED/);
  });

  it('rejects inverted thresholds and unknown crops', () => {
    expect(CropThresholdSchema.safeParse({ ...DEFAULT_THRESHOLDS.potato, dangerC: 5 }).success).toBe(false);
    expect(() => thresholdsFor('mango')).toThrow(/mango/);
  });
});

describe('classifyRiskInstant', () => {
  const cases: [number | null, number | null, string][] = [
    [null, null, 'UNKNOWN'],
    [1.5, 0.5, 'DANGER'],
    [2.0, 1.0, 'DANGER'], // at the threshold counts
    [3.5, 2.5, 'WATCH'], // median at or below watch
    [5.0, 1.8, 'WATCH'], // cold end of the band reaches danger
    [5.0, 3.0, 'GREEN'],
    [5.0, null, 'GREEN'],
  ];
  for (const [mid, low, expected] of cases) {
    it(`predicted ${mid} with band low ${low} is ${expected}`, () => {
      expect(classifyRiskInstant({ predictedMinC: mid, bandLowC: low }, potato)).toBe(expected);
    });
  }
});
