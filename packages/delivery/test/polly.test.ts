import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SynthesizeSpeechCommand } from '@aws-sdk/client-polly';
import { awsCredentialsAvailable, createPlaceholderSynthesizer, createPollySynthesizer } from '../src/polly';

/** Fake Polly client: records each request and answers per voice. */
function fakePolly(behaviour: Record<string, 'ok' | Error>) {
  const requests: Record<string, unknown>[] = [];
  return {
    requests,
    client: {
      send: async (cmd: SynthesizeSpeechCommand) => {
        const input = cmd.input as unknown as Record<string, unknown>;
        requests.push(input);
        const b = behaviour[input.VoiceId as string];
        if (b instanceof Error) throw b;
        return { AudioStream: { transformToByteArray: async () => new Uint8Array([0xff, 0xfb, 1, 2]) } };
      },
    } as never,
  };
}

describe('Polly synthesis', () => {
  it('uses Kajal neural with hi-IN first', async () => {
    const f = fakePolly({ Kajal: 'ok' });
    const out = await createPollySynthesizer({ region: 'us-east-1', client: f.client }).synthesize('आज रात पाला पड़ने का खतरा');
    expect(out).toMatchObject({ voice: 'Kajal', engine: 'neural', placeholder: false, mime: 'audio/mpeg' });
    expect(f.requests[0]).toMatchObject({ VoiceId: 'Kajal', Engine: 'neural', LanguageCode: 'hi-IN', OutputFormat: 'mp3' });
  });

  it('falls back to Aditi standard with hi-IN forced when neural is unavailable', async () => {
    const f = fakePolly({ Kajal: new Error('Engine not supported in this region'), Aditi: 'ok' });
    const out = await createPollySynthesizer({ region: 'ap-south-1', client: f.client }).synthesize('पाला');
    expect(out).toMatchObject({ voice: 'Aditi', engine: 'standard' });
    expect(f.requests[1]).toMatchObject({ VoiceId: 'Aditi', Engine: 'standard', LanguageCode: 'hi-IN' });
  });

  it('reports both causes when both voices fail', async () => {
    const f = fakePolly({ Kajal: new Error('denied'), Aditi: new Error('throttled') });
    await expect(createPollySynthesizer({ region: 'us-east-1', client: f.client }).synthesize('x')).rejects.toThrow(/Kajal neural: denied; Aditi standard: throttled/);
  });

  it('caps the text length sent to Polly', async () => {
    const f = fakePolly({ Kajal: 'ok' });
    await createPollySynthesizer({ region: 'us-east-1', client: f.client }).synthesize('क'.repeat(5000));
    expect((f.requests[0]!.Text as string).length).toBe(1500);
  });
});

describe('placeholder synthesis', () => {
  it('returns a real MP3 clip that is always flagged as a placeholder', async () => {
    const out = await createPlaceholderSynthesizer().synthesize('anything');
    expect(out.placeholder).toBe(true);
    expect(out.voice).toBe('placeholder');
    expect([...out.audio.slice(0, 3)]).toEqual([0x49, 0x44, 0x33]); // "ID3" MP3 header
  });

  it('detects credentials without reading their values', () => {
    expect(awsCredentialsAvailable({ AWS_ACCESS_KEY_ID: 'a', AWS_SECRET_ACCESS_KEY: 'b' })).toBe(true);
    expect(awsCredentialsAvailable({ AWS_PROFILE: 'dev' })).toBe(true);
  });

  it('honours AWS_SHARED_CREDENTIALS_FILE, as the AWS SDK does, instead of always looking in ~/.aws', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pala-creds-'));
    const file = join(dir, 'credentials');
    writeFileSync(file, '[default]\n');
    expect(awsCredentialsAvailable({ AWS_SHARED_CREDENTIALS_FILE: file })).toBe(true);
    // Pointing the SDK at a missing file means no credentials, even if ~/.aws/credentials exists.
    expect(awsCredentialsAvailable({ AWS_SHARED_CREDENTIALS_FILE: join(dir, 'missing') })).toBe(false);
  });
});
