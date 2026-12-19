import { randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '@pala/core';
import { createDocumentClient, createDynamoRepo, readingTtl } from '../src/repo/dynamo-repo';
import { createMemoryRepo } from '../src/repo/memory-repo';
import { clampLimit, MAX_QUERY_LIMIT } from '../src/repo/repo';
import { ensureTable } from '../src/repo/table';
import { repoContract } from './repo-contract';

repoContract('memory', async () => createMemoryRepo());

/**
 * DynamoDB Local runs the same suite when PALA_TEST_DDB_ENDPOINT is set, for example:
 *   docker run -d --rm -p 8000:8000 amazon/dynamodb-local -jar DynamoDBLocal.jar -inMemory
 *   PALA_TEST_DDB_ENDPOINT=http://localhost:8000 npm test
 */
const ddbEndpoint = process.env.PALA_TEST_DDB_ENDPOINT;
if (ddbEndpoint) {
  const cfg = loadConfig({ REPO: 'ddb', AWS_ENDPOINT_URL: ddbEndpoint, AWS_REGION: 'ap-south-1' });
  const doc = createDocumentClient(cfg);
  const raw = new DynamoDBClient({ region: 'ap-south-1', endpoint: ddbEndpoint, credentials: { accessKeyId: 'local', secretAccessKey: 'local' } });
  repoContract('dynamodb-local', async () => {
    const table = `pala-test-${randomUUID()}`;
    await ensureTable(raw, table);
    return createDynamoRepo(doc, table);
  });

  describe('ensureTable', () => {
    it('is idempotent', async () => {
      const table = `pala-test-${randomUUID()}`;
      expect(await ensureTable(raw, table)).toBe(true);
      expect(await ensureTable(raw, table)).toBe(false);
    });
  });
} else {
  describe.skip('Repo contract: dynamodb-local (set PALA_TEST_DDB_ENDPOINT to run)', () => {
    it('skipped', () => undefined);
  });
}

describe('repo helpers', () => {
  it('clamps query limits to a safe range', () => {
    expect(clampLimit(0)).toBe(1);
    expect(clampLimit(10.7)).toBe(10);
    expect(clampLimit(1e9)).toBe(MAX_QUERY_LIMIT);
    expect(clampLimit(Number.NaN)).toBe(MAX_QUERY_LIMIT);
  });

  it('computes reading TTL from receive time, not data time', () => {
    expect(readingTtl('2026-12-19T18:30:02.114Z')).toBe(1798309802);
  });
});
