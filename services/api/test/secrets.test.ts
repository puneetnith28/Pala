import { describe, expect, it, vi } from 'vitest';
import { GetParametersCommand } from '@aws-sdk/client-ssm';
import { createSsmReader, resolveSecrets } from '../src/secrets';

const FAKE_TOKEN = 'test-token-not-a-real-secret';

describe('resolveSecrets', () => {
  it('never calls SSM unless the source is ssm (the local server and sam local)', async () => {
    const read = vi.fn();
    const out = await resolveSecrets({ PALA_SECRETS_SOURCE: 'parameters', ADMIN_API_KEY: 'from-env' }, read);
    expect(read).not.toHaveBeenCalled();
    expect(out).toEqual({ env: { PALA_SECRETS_SOURCE: 'parameters', ADMIN_API_KEY: 'from-env' }, fromSsm: [], notInSsm: [] });
    expect(await resolveSecrets({}, read)).toEqual({ env: {}, fromSsm: [], notInSsm: [] });
    expect(read).not.toHaveBeenCalled();
  });

  it('reads only the secrets the environment leaves empty, under the prefix, and fills those found', async () => {
    const read = vi.fn(async (names: readonly string[]) => {
      expect(names).toEqual(['/pala/device-api-keys', '/pala/read-api-key', '/pala/telegram-bot-token', '/pala/telegram-chat-id', '/pala/gemini-api-key']);
      return { '/pala/device-api-keys': 'pala-dev-1:k', '/pala/telegram-bot-token': FAKE_TOKEN };
    });
    const env = { PALA_SECRETS_SOURCE: 'ssm', PALA_SSM_PREFIX: '/pala/', ADMIN_API_KEY: 'from-env', DEVICE_API_KEYS: '' };
    const out = await resolveSecrets(env, read);
    expect(out.env).toMatchObject({ ADMIN_API_KEY: 'from-env', DEVICE_API_KEYS: 'pala-dev-1:k', TELEGRAM_BOT_TOKEN: FAKE_TOKEN });
    expect(out.env).not.toHaveProperty('GEMINI_API_KEY');
    expect(out.fromSsm).toEqual(['DEVICE_API_KEYS', 'TELEGRAM_BOT_TOKEN']);
    expect(out.notInSsm).toEqual(['READ_API_KEY', 'TELEGRAM_CHAT_ID', 'GEMINI_API_KEY']);
    expect(env.DEVICE_API_KEYS).toBe(''); // the input is not mutated
  });

  it('skips SSM when every secret is already set', async () => {
    const read = vi.fn();
    const all = { DEVICE_API_KEYS: 'a', ADMIN_API_KEY: 'b', READ_API_KEY: 'r', TELEGRAM_BOT_TOKEN: 'c', TELEGRAM_CHAT_ID: '1', GEMINI_API_KEY: 'e' };
    await resolveSecrets({ PALA_SECRETS_SOURCE: 'ssm', PALA_SSM_PREFIX: '/pala/', ...all }, read);
    expect(read).not.toHaveBeenCalled();
  });

  it('refuses a prefix without leading and trailing slashes', async () => {
    for (const prefix of ['pala', '/pala', 'pala/', '', '/']) {
      await expect(resolveSecrets({ PALA_SECRETS_SOURCE: 'ssm', PALA_SSM_PREFIX: prefix }, vi.fn())).rejects.toThrow(/PALA_SSM_PREFIX/);
    }
  });
});

describe('createSsmReader', () => {
  it('asks for decryption and returns name → value for the parameters that exist', async () => {
    const send = vi.fn(async (cmd: GetParametersCommand) => {
      expect(cmd.input).toEqual({ Names: ['/pala/a', '/pala/b'], WithDecryption: true });
      return { Parameters: [{ Name: '/pala/a', Value: FAKE_TOKEN }], InvalidParameters: ['/pala/b'] };
    });
    const read = createSsmReader('ap-south-1', { send } as never);
    expect(await read(['/pala/a', '/pala/b'])).toEqual({ '/pala/a': FAKE_TOKEN });
  });

  it('reports a failure by error name only, never with a value', async () => {
    const err = Object.assign(new Error(`denied while reading ${FAKE_TOKEN}`), { name: 'AccessDeniedException' });
    const read = createSsmReader('ap-south-1', { send: vi.fn().mockRejectedValue(err) } as never);
    const failure = await read(['/pala/a']).catch((e: unknown) => e as Error);
    expect(failure.message).toBe('could not read secrets from SSM Parameter Store (AccessDeniedException)');
    expect(failure.message).not.toContain(FAKE_TOKEN);
  });
});
