import { PALA_CORE_VERSION } from '@pala/core';

export const simCoreVersion = (): string => PALA_CORE_VERSION;

export * from './prng';
export * from './scenarios';
export * from './generate';
export * from './runner';
export * from './replay';
