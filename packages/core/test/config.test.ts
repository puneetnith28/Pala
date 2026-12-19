import { describe, expect, it } from 'vitest';
import { ConfigError, awsClientConfig, dataModeBadge, loadConfig } from '../src/config';

const base = { DEVICE_API_KEYS: 'pala-dev-1:secret-one' };

describe('loadConfig', () => {
  it('applies safe defaults so the demo runs with zero external keys', () => {
    const cfg = loadConfig(base);
    expect(cfg.dataMode).toBe('simulated');
    expect(cfg.llmProvider).toBe('template');
    expect(cfg.repo).toBe('memory');
    expect(cfg.pollyRegion).toBe('us-east-1');
    expect(cfg.port).toBe(3000);
  });

  it('parses device keys into a lookup of key -> deviceId', () => {
    const cfg = loadConfig({ DEVICE_API_KEYS: 'pala-dev-1:k1, replay-farrukhabad:k2' });
    expect(cfg.deviceKeys.get('k1')).toBe('pala-dev-1');
    expect(cfg.deviceKeys.get('k2')).toBe('replay-farrukhabad');
  });

  it('rejects an invalid DATA_MODE with a readable message', () => {
    expect(() => loadConfig({ ...base, DATA_MODE: 'demo' })).toThrow(ConfigError);
    expect(() => loadConfig({ ...base, DATA_MODE: 'demo' })).toThrow(/DATA_MODE/);
  });

  it('requires a Gemini key when the gemini provider is selected', () => {
    expect(() => loadConfig({ ...base, LLM_PROVIDER: 'gemini' })).toThrow(/GEMINI_API_KEY/);
  });

  it('rejects malformed device key entries', () => {
    expect(() => loadConfig({ DEVICE_API_KEYS: 'no-separator' })).toThrow(/DEVICE_API_KEYS/);
  });

  it('rejects a key shared by two devices', () => {
    expect(() => loadConfig({ DEVICE_API_KEYS: 'a:same,b:same' })).toThrow(/DEVICE_API_KEYS/);
  });

  it('never echoes secret values in error messages', () => {
    try {
      loadConfig({ DEVICE_API_KEYS: 'bad', GEMINI_API_KEY: 'super-secret-value', LLM_PROVIDER: 'x' });
      expect.unreachable();
    } catch (err) {
      expect(String(err)).not.toContain('super-secret-value');
    }
  });

  it('defaults to the live forecast and requires a fixture path in fixture mode', () => {
    expect(loadConfig(base).forecastSource).toBe('live');
    expect(() => loadConfig({ ...base, FORECAST_SOURCE: 'fixture' })).toThrow(/FORECAST_FIXTURE/);
    expect(loadConfig({ ...base, FORECAST_SOURCE: 'fixture', FORECAST_FIXTURE: 'data/fixtures/x.json' }).forecastFixture).toBe('data/fixtures/x.json');
  });

  it('chooses the predicted device by data mode unless DEVICE_ID is set', () => {
    expect(loadConfig({ ...base, DATA_MODE: 'live' }).deviceId).toBe('pala-dev-1');
    expect(loadConfig({ ...base, DATA_MODE: 'simulated' }).deviceId).toBe('sim-farrukhabad');
    expect(loadConfig({ ...base, DATA_MODE: 'replay' }).deviceId).toBe('replay-farrukhabad');
    expect(loadConfig({ ...base, DEVICE_ID: 'probe-7' }).deviceId).toBe('probe-7');
  });

  it('defaults to dry-run delivery and requires a token and chat id for live delivery', () => {
    expect(loadConfig(base).deliveryMode).toBe('dry-run');
    expect(() => loadConfig({ ...base, DELIVERY_MODE: 'live' })).toThrow(/TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID/);
    expect(() => loadConfig({ ...base, TELEGRAM_CHAT_ID: 'abc' })).toThrow(/numeric chat id/);
    expect(loadConfig({ ...base, DELIVERY_MODE: 'live', TELEGRAM_BOT_TOKEN: '1:x', TELEGRAM_CHAT_ID: '42' }).telegramChatId).toBe('42');
  });

  it('returns a frozen object', () => {
    expect(Object.isFrozen(loadConfig(base))).toBe(true);
  });
});

describe('dataModeBadge', () => {
  it('changes the on-screen provenance badge with DATA_MODE', () => {
    expect(dataModeBadge(loadConfig({ ...base, DATA_MODE: 'live' }).dataMode)).toBe('LIVE SENSOR');
    expect(dataModeBadge(loadConfig({ ...base, DATA_MODE: 'simulated' }).dataMode)).toBe('SIMULATED');
    expect(dataModeBadge(loadConfig({ ...base, DATA_MODE: 'replay' }).dataMode)).toBe('REPLAY');
  });
});

describe('awsClientConfig', () => {
  it('omits the endpoint when no override is configured', () => {
    expect(awsClientConfig(loadConfig(base))).toEqual({ region: 'ap-south-1' });
  });

  it('applies the endpoint override for local stand-ins such as DynamoDB Local', () => {
    const cfg = loadConfig({ ...base, AWS_ENDPOINT_URL: 'http://localhost:8000' });
    expect(awsClientConfig(cfg)).toEqual({ region: 'ap-south-1', endpoint: 'http://localhost:8000' });
  });

  it('can target a different region, for example Polly', () => {
    expect(awsClientConfig(loadConfig(base), 'us-east-1').region).toBe('us-east-1');
  });
});
