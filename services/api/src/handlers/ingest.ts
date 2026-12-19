import { errorResult, json, parseJsonBody } from '../http/responses';
import type { Handler } from '../http/types';
import { type IngestDeps, ingestReading } from '../services/ingest';

/** POST /readings: thin adapter from HTTP to the ingest service. */
export function createIngestHandler(deps: IngestDeps): Handler {
  return async (event) => {
    const body = parseJsonBody(event);
    // Authenticate before reporting body problems, except for oversized bodies.
    if (!body.ok && body.result.statusCode === 413) return body.result;
    const outcome = await ingestReading(deps, event.headers['x-api-key'], body.ok ? body.value : undefined);
    switch (outcome.kind) {
      case 'unauthorized':
        return errorResult(401, 'unauthorized');
      case 'invalid':
        return body.ok ? errorResult(400, outcome.error) : body.result;
      case 'duplicate':
        return json(200, { accepted: true, duplicate: true, deviceId: outcome.deviceId, ts: outcome.ts });
      case 'stored':
        return json(202, {
          accepted: true,
          duplicate: false,
          deviceId: outcome.reading.deviceId,
          ts: outcome.reading.ts,
          quality: outcome.reading.quality,
        });
    }
  };
}
