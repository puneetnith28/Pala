/**
 * Time helpers. Store UTC everywhere; display Asia/Kolkata (UTC+5:30, no daylight saving).
 */

export const IST_OFFSET_MINUTES = 330;
const MS_PER_MINUTE = 60_000;
export const MS_PER_HOUR = 3_600_000;

/** Canonical UTC ISO string for any parseable instant; throws on invalid input. */
export function toUtcIso(input: string | number | Date): string {
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) throw new RangeError(`Invalid timestamp: ${String(input)}`);
  return d.toISOString();
}

/** Wall-clock IST rendering, e.g. `2026-12-20 05:40` (for logs and labels). */
export function formatIst(tsUtc: string): string {
  const shifted = new Date(new Date(tsUtc).getTime() + IST_OFFSET_MINUTES * MS_PER_MINUTE);
  return shifted.toISOString().slice(0, 16).replace('T', ' ');
}

/** 12-hour IST clock label farmers recognise, e.g. `5:40 AM`. */
export function formatIstClock(tsUtc: string): string {
  const shifted = new Date(new Date(tsUtc).getTime() + IST_OFFSET_MINUTES * MS_PER_MINUTE);
  const h24 = shifted.getUTCHours();
  const minutes = String(shifted.getUTCMinutes()).padStart(2, '0');
  const suffix = h24 < 12 ? 'AM' : 'PM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${minutes} ${suffix}`;
}

/** Hours between two instants (b - a). */
export function hoursBetween(aUtc: string, bUtc: string): number {
  return (new Date(bUtc).getTime() - new Date(aUtc).getTime()) / MS_PER_HOUR;
}

/** Adds minutes to a UTC instant, returning a canonical ISO string. */
export function addMinutes(tsUtc: string, minutes: number): string {
  return new Date(new Date(tsUtc).getTime() + minutes * MS_PER_MINUTE).toISOString();
}
