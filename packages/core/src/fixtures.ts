import readingCases from '../fixtures/readings.json' with { type: 'json' };

/** A named payload used by tests in every package. `valid` states the schema's expected verdict. */
export interface ReadingFixture {
  readonly name: string;
  readonly valid: boolean;
  readonly payload: Record<string, unknown>;
  readonly comment?: string;
}

export const READING_FIXTURES: readonly ReadingFixture[] = Object.freeze(
  readingCases as ReadingFixture[],
);

export function readingFixture(name: string): ReadingFixture {
  const found = READING_FIXTURES.find((f) => f.name === name);
  if (!found) throw new Error(`Unknown reading fixture: ${name}`);
  return found;
}
