import { describe, expect, it } from 'vitest';
import { PALA_CORE_VERSION, ReadingSchema, readingFixture } from '@pala/core';
import { simCoreVersion } from '../src/index';

describe('sim workspace', () => {
  it('resolves @pala/core across the workspace boundary', () => {
    expect(simCoreVersion()).toBe(PALA_CORE_VERSION);
  });

  it('shares the reading contract with the API', () => {
    expect(ReadingSchema.parse(readingFixture('simulator-reading').payload).source).toBe('simulator');
  });
});
