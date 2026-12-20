import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** One request as the fake Bot API saw it. `raw` is the body as latin1, enough to find multipart field names. */
export interface FakeCall {
  method: string;
  path: string;
  contentType: string;
  json?: Record<string, unknown>;
  raw: string;
}

export interface FakeReply {
  status: number;
  body: unknown;
  delayMs?: number;
}

export type Responder = (call: FakeCall, index: number) => FakeReply;

export const okReply = (result: unknown = { message_id: 1 }): FakeReply => ({ status: 200, body: { ok: true, result } });
export const errorReply = (status: number, description: string): FakeReply => ({ status, body: { ok: false, error_code: status, description } });

/** A fake Telegram Bot API over real HTTP on 127.0.0.1. Each call is recorded, then answered by `respond`. */
export function startFakeTelegram(respond: Responder = () => okReply()): Promise<{ url: string; calls: FakeCall[]; close: () => Promise<void> }> {
  const calls: FakeCall[] = [];
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('latin1');
      const contentType = req.headers['content-type'] ?? '';
      const call: FakeCall = {
        method: (req.url ?? '').split('/').pop() ?? '',
        path: req.url ?? '',
        contentType,
        json: contentType.includes('application/json') ? (JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>) : undefined,
        raw,
      };
      calls.push(call);
      const reply = respond(call, calls.length - 1);
      const send = () => res.writeHead(reply.status, { 'content-type': 'application/json' }).end(JSON.stringify(reply.body));
      if (reply.delayMs) setTimeout(send, reply.delayMs);
      else send();
    });
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve({
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        calls,
        close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }),
      }),
    ),
  );
}
