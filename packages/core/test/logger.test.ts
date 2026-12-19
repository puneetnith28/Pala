import { describe, expect, it } from 'vitest';
import { REDACTED, createLogger } from '../src/logger';

function capture() {
  const lines: string[] = [];
  return { lines, sink: (l: string) => lines.push(l) };
}

const fixedNow = () => new Date('2026-12-19T12:00:00.000Z');

describe('createLogger', () => {
  it('writes one JSON object per line with component and timestamp', () => {
    const { lines, sink } = capture();
    createLogger({ component: 'api', sink, now: fixedNow }).info('reading stored', { deviceId: 'pala-dev-1' });
    expect(JSON.parse(lines[0]!)).toEqual({
      ts: '2026-12-19T12:00:00.000Z',
      level: 'info',
      component: 'api',
      msg: 'reading stored',
      deviceId: 'pala-dev-1',
    });
  });

  it('filters messages below the configured level', () => {
    const { lines, sink } = capture();
    const log = createLogger({ component: 'api', level: 'warn', sink });
    log.info('hidden');
    log.warn('shown');
    expect(lines).toHaveLength(1);
  });

  it('redacts secret-looking fields', () => {
    const { lines, sink } = capture();
    createLogger({ component: 'api', sink }).info('auth', { apiKey: 'abc', botToken: 'xyz', chatId: '123', deviceId: 'd' });
    const entry = JSON.parse(lines[0]!);
    expect(entry.apiKey).toBe(REDACTED);
    expect(entry.botToken).toBe(REDACTED);
    expect(entry.chatId).toBe(REDACTED);
    expect(entry.deviceId).toBe('d');
  });

  it('serialises errors and carries child fields', () => {
    const { lines, sink } = capture();
    createLogger({ component: 'sim', sink }).child({ deviceId: 'sim-1' }).error('post failed', { err: new Error('boom') });
    const entry = JSON.parse(lines[0]!);
    expect(entry.deviceId).toBe('sim-1');
    expect(entry.err).toEqual({ name: 'Error', message: 'boom' });
  });
});
