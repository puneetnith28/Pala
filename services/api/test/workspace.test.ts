import { describe, expect, it } from 'vitest';
import { PALA_CORE_VERSION, ReadingSchema, readingFixture } from '@pala/core';
import { apiCoreVersion } from '../src/index';

describe('api workspace', () => {
  it('resolves @pala/core across the workspace boundary', () => {
    expect(apiCoreVersion()).toBe(PALA_CORE_VERSION);
  });

  it('shares the reading contract with the simulator', () => {
    expect(ReadingSchema.safeParse(readingFixture('probe-disconnected-127').payload).success).toBe(false);
  });
});
