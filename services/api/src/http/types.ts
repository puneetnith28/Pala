/**
 * API Gateway HTTP API (payload format 2.0) event subset used by every handler, so the same
 * functions run under Express, `sam local`, tests and Lambda.
 */
export interface HttpEvent {
  rawPath: string;
  requestContext: { http: { method: string; path: string } };
  /** Header names are lower-cased. */
  headers: Record<string, string | undefined>;
  queryStringParameters?: Record<string, string | undefined>;
  pathParameters?: Record<string, string | undefined>;
  body?: string;
  isBase64Encoded?: boolean;
}

export interface HttpResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  /** Binary bodies (audio) are base64 encoded, as API Gateway expects. */
  isBase64Encoded?: boolean;
}

export type Handler = (event: HttpEvent) => Promise<HttpResult>;
