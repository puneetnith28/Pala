import { getTimes } from 'suncalc';
import { IST_OFFSET_MINUTES, formatIst } from './time';

/**
 * Sunrise and sunset for a civil day in India (IST, UTC+5:30, no daylight saving), using
 * suncalc. Outputs are given in UTC (for storage and maths) and IST (for display).
 */

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface SunTimesResult {
  dateIst: string;
  sunriseUtc: string;
  sunsetUtc: string;
  sunriseIst: string;
  sunsetIst: string;
}

/** IST noon of a civil date as a JS Date, the anchor suncalc uses to pick the day. */
function istNoon(dateIst: string): Date {
  if (!DATE_PATTERN.test(dateIst)) throw new RangeError(`date must look like YYYY-MM-DD, got ${dateIst}`);
  return new Date(Date.parse(`${dateIst}T12:00:00Z`) - IST_OFFSET_MINUTES * 60_000);
}

export function sunTimes(dateIst: string, lat: number, lon: number): SunTimesResult {
  const t = getTimes(istNoon(dateIst), lat, lon, 0, IST_OFFSET_MINUTES);
  if (!t.sunrise || !t.sunset) throw new RangeError(`no sunrise/sunset on ${dateIst} at ${lat},${lon}`);
  const sunriseUtc = t.sunrise.toISOString();
  const sunsetUtc = t.sunset.toISOString();
  return { dateIst, sunriseUtc, sunsetUtc, sunriseIst: formatIst(sunriseUtc), sunsetIst: formatIst(sunsetUtc) };
}

/** Adds days to an ISO date string (YYYY-MM-DD). */
export function addDays(dateIst: string, days: number): string {
  if (!DATE_PATTERN.test(dateIst)) throw new RangeError(`date must look like YYYY-MM-DD, got ${dateIst}`);
  return new Date(Date.parse(`${dateIst}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export interface NightWindow {
  /** IST date of the evening the night starts on. */
  eveningIst: string;
  sunsetTs: string;
  sunriseTs: string;
  lengthHours: number;
}

/** The night from sunset on `eveningIst` to sunrise on the following IST morning. */
export function nightWindow(eveningIst: string, lat: number, lon: number): NightWindow {
  const sunsetTs = sunTimes(eveningIst, lat, lon).sunsetUtc;
  const sunriseTs = sunTimes(addDays(eveningIst, 1), lat, lon).sunriseUtc;
  return { eveningIst, sunsetTs, sunriseTs, lengthHours: (Date.parse(sunriseTs) - Date.parse(sunsetTs)) / 3_600_000 };
}

/** The IST civil date of a UTC instant. */
export function istDate(tsUtc: string): string {
  return formatIst(tsUtc).slice(0, 10);
}
