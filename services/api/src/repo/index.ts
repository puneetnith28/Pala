import type { Config } from '@pala/core';
import { createDocumentClient, createDynamoRepo } from './dynamo-repo';
import { createMemoryRepo } from './memory-repo';
import type { Repo } from './repo';

export * from './repo';
export { createMemoryRepo } from './memory-repo';
export { createDocumentClient, createDynamoRepo, readingTtl, READING_TTL_SECONDS } from './dynamo-repo';
export { ensureTable } from './table';

/** Chooses the repository implementation from configuration (`REPO=memory|ddb`). */
export function createRepo(cfg: Config): Repo {
  return cfg.repo === 'ddb' ? createDynamoRepo(createDocumentClient(cfg), cfg.ddbTable) : createMemoryRepo();
}
