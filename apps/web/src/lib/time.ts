/**
 * Display times are always India Standard Time (UTC+5:30, no daylight saving), computed by
 * offset rather than the browser's zone, so a judge abroad sees the same clock as a farmer.
 */
const IST_OFFSET_MS = 330 * 60_000;

function istParts(tsUtc: string | number): { h: number; m: number } {
  const d = new Date(new Date(tsUtc).getTime() + IST_OFFSET_MS);
  return { h: d.getUTCHours(), m: d.getUTCMinutes() };
}

/** "9 PM", "5:40 AM": the 12-hour clock farmers use; whole hours drop ":00". */
export function istClock(tsUtc: string | number): string {
  const { h, m } = istParts(tsUtc);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const suffix = h < 12 ? 'AM' : 'PM';
  return m === 0 ? `${h12} ${suffix}` : `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** Hindi part of day for a 12-hour time: सुबह, दोपहर, शाम or रात. */
export function hindiDayPart(h: number): string {
  if (h >= 4 && h < 12) return 'सुबह';
  if (h >= 12 && h < 16) return 'दोपहर';
  if (h >= 16 && h < 20) return 'शाम';
  return 'रात';
}

/** "सुबह 5:40", "रात 9 बजे". */
export function istClockHi(tsUtc: string | number): string {
  const { h, m } = istParts(tsUtc);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${hindiDayPart(h)} ${h12} बजे` : `${hindiDayPart(h)} ${h12}:${String(m).padStart(2, '0')}`;
}

/** The IST calendar date "19 Dec 2026". */
export function istDateLabel(tsUtc: string | number): string {
  const d = new Date(new Date(tsUtc).getTime() + IST_OFFSET_MS);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Whole minutes between two instants (b - a), never negative. */
export function minutesBetween(aUtc: string | number, bUtc: string | number): number {
  return Math.max(0, Math.floor((new Date(bUtc).getTime() - new Date(aUtc).getTime()) / 60_000));
}

/** "just now", "4 min ago", "2 h 5 min ago". */
export function ageLabel(minutes: number, lang: 'hi' | 'en'): string {
  if (minutes < 1) return lang === 'hi' ? 'अभी' : 'just now';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (lang === 'hi') return h > 0 ? `${h} घंटे ${m} मिनट पहले` : `${m} मिनट पहले`;
  return h > 0 ? `${h} h ${m} min ago` : `${m} min ago`;
}
