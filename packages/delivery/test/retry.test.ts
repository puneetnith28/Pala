import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createAudioCache, createDeadLetterLog, createDryRunSender, createPlaceholderSynthesizer, deliverOnce, isRetryable, type Sender, TelegramError, withRetry } from '../src';

const recordSleeps = () => {
  const sleeps: number[] = [];
  return { sleeps, sleep: async (ms: number) => void sleeps.push(ms) };
};

describe('withRetry', () => {
  it('retries a transient failure with exponential backoff and then succeeds', async () => {
    const { sleeps, sleep } = recordSleeps();
    let calls = 0;
    const result = await withRetry(
      async () => {
        calls++;
        if (calls < 3) throw new TelegramError('sendMessage', 503, 'Service Unavailable');
        return 'ok';
      },
      { baseDelayMs: 100, sleep },
    );
    expect(result).toBe('ok');
    expect(calls).toBe(3);
    expect(sleeps).toEqual([100, 200]);
  });

  it("honours Telegram's retry_after once, and gives up on a second rate limit", async () => {
    const { sleeps, sleep } = recordSleeps();
    let calls = 0;
    const second = new TelegramError('sendMessage', 429, 'Too Many Requests', 4);
    await expect(
      withRetry(
        async () => {
          if (++calls === 1) throw new TelegramError('sendMessage', 429, 'Too Many Requests', 7);
          throw second;
        },
        { attempts: 5, baseDelayMs: 100, sleep },
      ),
    ).rejects.toBe(second);
    expect(calls).toBe(2);
    expect(sleeps).toEqual([7_000]);
  });

  it('does not wait out a retry_after longer than the bound', async () => {
    const { sleeps, sleep } = recordSleeps();
    let calls = 0;
    await expect(
      withRetry(async () => {
        calls++;
        throw new TelegramError('sendMessage', 429, 'Too Many Requests', 120);
      }, { sleep }),
    ).rejects.toMatchObject({ status: 429 });
    expect(calls).toBe(1);
    expect(sleeps).toEqual([]);
  });

  it('does not retry a permanent error such as a bad request', async () => {
    const { sleeps, sleep } = recordSleeps();
    let calls = 0;
    const permanent = new TelegramError('sendMessage', 400, 'Bad Request: chat not found');
    await expect(
      withRetry(
        async () => {
          calls++;
          throw permanent;
        },
        { sleep },
      ),
    ).rejects.toBe(permanent);
    expect(calls).toBe(1);
    expect(sleeps).toEqual([]);
    expect(isRetryable(permanent)).toBe(false);
  });

  it('gives up after the configured attempts and rethrows the last error', async () => {
    const { sleeps, sleep } = recordSleeps();
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls++;
          throw new Error(`network down ${calls}`);
        },
        { attempts: 4, baseDelayMs: 10, sleep },
      ),
    ).rejects.toThrow('network down 4');
    expect(calls).toBe(4);
    expect(sleeps).toEqual([10, 20, 40]);
  });
});

describe('dead-letter log', () => {
  it('appends one JSON line per entry and creates the directory', () => {
    const path = join(mkdtempSync(join(tmpdir(), 'pala-dl-')), 'nested', 'dead-letter.ndjson');
    const log = createDeadLetterLog(path);
    log.record({ ts: '2026-12-19T00:00:00.000Z', fieldId: 'f', alertTs: '2026-12-18T20:00:00.000Z', channel: 'text', error: 'text: 503', attempts: 1 });
    log.record({ ts: '2026-12-19T00:05:00.000Z', fieldId: 'f', alertTs: '2026-12-18T20:00:00.000Z', channel: 'voice', error: 'voice: 503', attempts: 1 });
    const lines = readFileSync(path, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { channel: string });
    expect(lines.map((l) => l.channel)).toEqual(['text', 'voice']);
  });
});

describe('deliverOnce failure handling', () => {
  const message = { headlineHi: 'पाला', bodyHi: 'आज रात पाला संभव है।', headlineEn: 'Frost', bodyEn: 'Frost is possible tonight.', sources: ['ICAR'] };
  const cache = () => createAudioCache(mkdtempSync(join(tmpdir(), 'pala-dlv-')));

  it('retries a flaky text send and reports it delivered', async () => {
    let textCalls = 0;
    const sender: Sender = {
      mode: 'live',
      sendText: async () => {
        if (++textCalls === 1) throw new TelegramError('sendMessage', 502, 'Bad Gateway');
      },
      sendVoice: async () => ({ method: 'voice-mp3' as const }),
    };
    const r = await deliverOnce({ message, sender, synth: createPlaceholderSynthesizer(), cache: cache(), retry: { sleep: async () => undefined } });
    expect(textCalls).toBe(2);
    expect(r.status).toBe('delivered');
  });

  it('marks a channel failed after retries and the alert partial, with the error kept', async () => {
    const sender: Sender = {
      mode: 'live',
      sendText: async () => undefined,
      sendVoice: async () => {
        throw new TelegramError('sendVoice', 503, 'Service Unavailable');
      },
    };
    const r = await deliverOnce({ message, sender, synth: createPlaceholderSynthesizer(), cache: cache(), retry: { sleep: async () => undefined } });
    expect(r.channels).toEqual({ text: 'sent', voice: 'failed' });
    expect(r.status).toBe('partial');
    expect(r.errors.join(' ')).toMatch(/^voice/);
  });

  it('sends only the requested channels and reports the others skipped', async () => {
    const sender = createDryRunSender();
    const r = await deliverOnce({ message, sender, synth: createPlaceholderSynthesizer(), cache: cache(), channels: { text: false, voice: true } });
    expect(r.channels).toEqual({ text: 'skipped', voice: 'dry-run' });
    expect(sender.records.map((x) => x.channel)).toEqual(['voice']);
  });
});
