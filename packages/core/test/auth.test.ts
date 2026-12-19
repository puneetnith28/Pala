import { describe, expect, it } from 'vitest';
import { authenticateDevice, secretMatches } from '../src/auth';

const keys = new Map([
  ['key-for-probe', 'pala-dev-1'],
  ['key-for-sim', 'sim-farrukhabad'],
]);

describe('authenticateDevice', () => {
  it('accepts a known key for its own device', () => {
    expect(authenticateDevice(keys, 'key-for-probe', 'pala-dev-1')).toEqual({ ok: true, deviceId: 'pala-dev-1' });
  });

  it('rejects a missing key', () => {
    expect(authenticateDevice(keys, undefined, 'pala-dev-1')).toEqual({ ok: false, reason: 'missing-key' });
    expect(authenticateDevice(keys, '', 'pala-dev-1')).toEqual({ ok: false, reason: 'missing-key' });
  });

  it('rejects an unknown key', () => {
    expect(authenticateDevice(keys, 'guess', 'pala-dev-1')).toEqual({ ok: false, reason: 'unknown-key' });
  });

  it('rejects a valid key used to post as a different device', () => {
    expect(authenticateDevice(keys, 'key-for-sim', 'pala-dev-1')).toEqual({ ok: false, reason: 'device-mismatch' });
  });

  it('returns the device when no device is claimed (admin-style lookups)', () => {
    expect(authenticateDevice(keys, 'key-for-sim')).toEqual({ ok: true, deviceId: 'sim-farrukhabad' });
  });
});

describe('secretMatches', () => {
  it('compares shared secrets and refuses empty values', () => {
    expect(secretMatches('admin-secret', 'admin-secret')).toBe(true);
    expect(secretMatches('admin-secret', 'admin-secreT')).toBe(false);
    expect(secretMatches(undefined, 'x')).toBe(false);
    expect(secretMatches('x', undefined)).toBe(false);
  });
});
