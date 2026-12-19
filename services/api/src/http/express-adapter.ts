import express, { type Express, type Request, type Response } from 'express';
import type { Handler, HttpEvent } from './types';

/** Express reads raw bodies up to this size; the handlers enforce their own, smaller limit (413). */
const RAW_BODY_LIMIT = '64kb';

function firstValue(v: unknown): string | undefined {
  if (typeof v === 'string') return v;
  if (Array.isArray(v) && typeof v[0] === 'string') return v[0];
  return undefined;
}

/** Converts an Express request into the HTTP API v2 event shape used by every handler. */
export function toHttpEvent(req: Request): HttpEvent {
  const headers = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k.toLowerCase(), firstValue(v)]));
  const query = Object.fromEntries(Object.entries(req.query).map(([k, v]) => [k, firstValue(v)]));
  return {
    rawPath: req.path,
    requestContext: { http: { method: req.method, path: req.path } },
    headers,
    queryStringParameters: Object.keys(query).length > 0 ? query : undefined,
    body: typeof req.body === 'string' && req.body.length > 0 ? req.body : undefined,
    isBase64Encoded: false,
  };
}

/** Wraps a Lambda-style handler in an Express app: one catch-all route, no logic of its own. */
export function createExpressApp(handler: Handler): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.text({ type: () => true, limit: RAW_BODY_LIMIT }));
  app.use(async (req: Request, res: Response) => {
    const result = await handler(toHttpEvent(req));
    res.status(result.statusCode).set(result.headers).send(result.isBase64Encoded ? Buffer.from(result.body, 'base64') : result.body);
  });
  return app;
}
