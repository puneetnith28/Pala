/**
 * Creates the DynamoDB table (idempotent). Point AWS_ENDPOINT_URL at DynamoDB Local for
 * local development:
 *   docker run -d --rm -p 8000:8000 amazon/dynamodb-local -jar DynamoDBLocal.jar -inMemory -sharedDb
 *   AWS_ENDPOINT_URL=http://localhost:8000 npm run db:create-table
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { awsClientConfig, createLogger, loadConfig } from '@pala/core';
import { ensureTable } from '../services/api/src/repo/table';

const config = loadConfig();
const log = createLogger({ component: 'create-table', level: config.logLevel });
const local = config.awsEndpointUrl && !process.env.AWS_ACCESS_KEY_ID && !process.env.AWS_PROFILE;
const client = new DynamoDBClient({
  ...awsClientConfig(config),
  ...(local ? { credentials: { accessKeyId: 'local', secretAccessKey: 'local' } } : {}),
});

ensureTable(client, config.ddbTable)
  .then((created) => log.info(created ? 'table created' : 'table already exists', { table: config.ddbTable, endpoint: config.awsEndpointUrl ?? 'aws' }))
  .catch((err: unknown) => {
    log.error('table creation failed', { table: config.ddbTable, err });
    process.exitCode = 1;
  });
