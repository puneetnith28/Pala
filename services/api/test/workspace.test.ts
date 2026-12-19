import { describe, expect, it } from 'vitest';
import { PALA_CORE_VERSION } from '@pala/core';
import { apiCoreVersion } from '../src/index';

describe('api workspace', () => {
  it('resolves @pala/core across the workspace boundary', () => {
    expect(apiCoreVersion()).toBe(PALA_CORE_VERSION);
  });
});
