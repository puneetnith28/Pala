import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Prototype-grade device authentication: a static key per device, sent in the `x-api-key`
 * header. A key authenticates exactly one device, so a valid key cannot post readings on
 * behalf of another device. Comparison is constant-time over SHA-256 digests.
 */

export type DeviceAuthResult =
  | { ok: true; deviceId: string }
  | { ok: false; reason: 'missing-key' | 'unknown-key' | 'device-mismatch' };

const digest = (s: string): Buffer => createHash('sha256').update(s, 'utf8').digest();

/** Finds the device for a presented key without short-circuiting on the first byte mismatch. */
function lookupDevice(deviceKeys: ReadonlyMap<string, string>, presentedKey: string): string | undefined {
  const presented = digest(presentedKey);
  let match: string | undefined;
  for (const [key, deviceId] of deviceKeys) {
    if (timingSafeEqual(presented, digest(key)) && match === undefined) match = deviceId;
  }
  return match;
}

export function authenticateDevice(
  deviceKeys: ReadonlyMap<string, string>,
  presentedKey: string | undefined,
  claimedDeviceId?: string,
): DeviceAuthResult {
  if (!presentedKey) return { ok: false, reason: 'missing-key' };
  const deviceId = lookupDevice(deviceKeys, presentedKey);
  if (!deviceId) return { ok: false, reason: 'unknown-key' };
  if (claimedDeviceId !== undefined && claimedDeviceId !== deviceId) {
    return { ok: false, reason: 'device-mismatch' };
  }
  return { ok: true, deviceId };
}

/** Constant-time check of a single shared secret, for example the admin key. */
export function secretMatches(expected: string | undefined, presented: string | undefined): boolean {
  if (!expected || !presented) return false;
  return timingSafeEqual(digest(expected), digest(presented));
}
