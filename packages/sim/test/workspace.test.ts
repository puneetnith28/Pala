import { describe, expect, it } from 'vitest';
import { PALA_CORE_VERSION } from '@pala/core';
import { simCoreVersion } from '../src/index';

describe('sim workspace', () => {
  it('resolves @pala/core across the workspace boundary', () => {
    expect(simCoreVersion()).toBe(PALA_CORE_VERSION);
  });
});
