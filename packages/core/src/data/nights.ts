import { type NightWindow, addDays, nightWindow } from '../sun';
import type { HourlyWeather } from '../weather/archive';

/**
 * Turns hourly weather into one row per night (sunset on an IST evening to the next sunrise).
 * Features describe conditions at and shortly after sunset; the target is the night's minimum.
 * Nights with a data gap longer than one hour inside the window are excluded, never patched.
 */

export interface RadiationThresholds {
  /** Night-mean cloud cover at or below this counts as clear (working assumption). */
  clearMaxCloudPct: number;
  /** Night-mean wind at or below this counts as calm (working assumption). */
  calmMaxWindKmh: number;
}

/** Working assumptions, configurable and documented in docs/NIGHTS.md; not verified thresholds. */
export const DEFAULT_RADIATION_THRESHOLDS: RadiationThresholds = { clearMaxCloudPct: 20, calmMaxWindKmh: 8 };

export interface NightRow {
  evening: string;
  winter: string;
  sunsetTs: string;
  sunriseTs: string;
  lengthH: number;
  tSunsetC: number;
  dewSunsetC: number;
  rhSunsetPct: number;
  tPlus2C: number;
  cooling2hC: number;
  cloudEveningPct: number;
  windEveningKmh: number;
  cloudNightPct: number;
  windNightKmh: number;
  tMinC: number;
  tMinTs: string;
  radiationLike: boolean;
}

export interface ExcludedNight {
  evening: string;
  reason: string;
}

const HOUR_MS = 3_600_000;
const EVENING_HOURS = 3;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Winter label for an evening date: December evenings belong to the winter starting that year. */
export function winterOf(evening: string): string {
  const year = Number(evening.slice(0, 4));
  const month = Number(evening.slice(5, 7));
  const start = month >= 10 ? year : year - 1;
  return `${start}-${start + 1}`;
}

class HourlyIndex {
  private readonly byMs = new Map<number, HourlyWeather>();
  constructor(rows: readonly HourlyWeather[]) {
    for (const r of rows) this.byMs.set(Date.parse(r.ts), r);
  }
  /** Linear interpolation of a field at an instant between the two surrounding whole hours. */
  at(ms: number, field: 'tempC' | 'dewC' | 'rhPct'): number | undefined {
    const lo = Math.floor(ms / HOUR_MS) * HOUR_MS;
    const a = this.byMs.get(lo);
    if (!a) return undefined;
    if (ms === lo) return a[field];
    const b = this.byMs.get(lo + HOUR_MS);
    if (!b) return undefined;
    return a[field] + ((b[field] - a[field]) * (ms - lo)) / HOUR_MS;
  }
  /** Whole-hour rows with startMs <= t <= endMs; undefined if any hour in that span is missing. */
  span(startMs: number, endMs: number): HourlyWeather[] | undefined {
    const out: HourlyWeather[] = [];
    for (let t = Math.ceil(startMs / HOUR_MS) * HOUR_MS; t <= endMs; t += HOUR_MS) {
      const row = this.byMs.get(t);
      if (!row) return undefined;
      out.push(row);
    }
    return out;
  }
}

const mean = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;

function buildNight(index: HourlyIndex, w: NightWindow, thresholds: RadiationThresholds): NightRow | ExcludedNight {
  const sunsetMs = Date.parse(w.sunsetTs);
  const sunriseMs = Date.parse(w.sunriseTs);
  const night = index.span(sunsetMs, sunriseMs);
  const evening = index.span(sunsetMs, sunsetMs + EVENING_HOURS * HOUR_MS);
  const tSunset = index.at(sunsetMs, 'tempC');
  const dewSunset = index.at(sunsetMs, 'dewC');
  const rhSunset = index.at(sunsetMs, 'rhPct');
  const tPlus2 = index.at(sunsetMs + 2 * HOUR_MS, 'tempC');
  const tSunrise = index.at(sunriseMs, 'tempC');
  if (!night || night.length === 0 || !evening || evening.length === 0) return { evening: w.eveningIst, reason: 'missing hourly data inside the night' };
  if ([tSunset, dewSunset, rhSunset, tPlus2, tSunrise].some((v) => v === undefined)) {
    return { evening: w.eveningIst, reason: 'cannot interpolate at sunset, sunset+2h or sunrise' };
  }

  // Minimum over whole hours inside the night plus the interpolated sunset/sunrise end points.
  const candidates = [
    { ts: w.sunsetTs, t: tSunset! },
    ...night.map((r) => ({ ts: r.ts, t: r.tempC })),
    { ts: w.sunriseTs, t: tSunrise! },
  ];
  const min = candidates.reduce((best, c) => (c.t < best.t ? c : best));
  const cloudNight = mean(night.map((r) => r.cloudPct));
  const windNight = mean(night.map((r) => r.windKmh));

  return {
    evening: w.eveningIst,
    winter: winterOf(w.eveningIst),
    sunsetTs: w.sunsetTs,
    sunriseTs: w.sunriseTs,
    lengthH: round2(w.lengthHours),
    tSunsetC: round2(tSunset!),
    dewSunsetC: round2(dewSunset!),
    rhSunsetPct: round2(rhSunset!),
    tPlus2C: round2(tPlus2!),
    cooling2hC: round2(tSunset! - tPlus2!),
    cloudEveningPct: round2(mean(evening.map((r) => r.cloudPct))),
    windEveningKmh: round2(mean(evening.map((r) => r.windKmh))),
    cloudNightPct: round2(cloudNight),
    windNightKmh: round2(windNight),
    tMinC: round2(min.t),
    tMinTs: new Date(Date.parse(min.ts)).toISOString(),
    radiationLike: cloudNight <= thresholds.clearMaxCloudPct && windNight <= thresholds.calmMaxWindKmh,
  };
}

const isExcluded = (x: NightRow | ExcludedNight): x is ExcludedNight => 'reason' in x;

/** Builds nights for every evening from `firstEvening` to `lastEvening` (IST dates, inclusive). */
export function buildNights(args: {
  rows: readonly HourlyWeather[];
  lat: number;
  lon: number;
  firstEvening: string;
  lastEvening: string;
  thresholds?: RadiationThresholds;
}): { nights: NightRow[]; excluded: ExcludedNight[] } {
  const index = new HourlyIndex(args.rows);
  const thresholds = args.thresholds ?? DEFAULT_RADIATION_THRESHOLDS;
  const nights: NightRow[] = [];
  const excluded: ExcludedNight[] = [];
  for (let d = args.firstEvening; d <= args.lastEvening; d = addDays(d, 1)) {
    const result = buildNight(index, nightWindow(d, args.lat, args.lon), thresholds);
    if (isExcluded(result)) excluded.push(result);
    else nights.push(result);
  }
  return { nights, excluded };
}

export const NIGHT_COLUMNS: readonly (keyof NightRow)[] = [
  'evening', 'winter', 'sunsetTs', 'sunriseTs', 'lengthH', 'tSunsetC', 'dewSunsetC', 'rhSunsetPct', 'tPlus2C',
  'cooling2hC', 'cloudEveningPct', 'windEveningKmh', 'cloudNightPct', 'windNightKmh', 'tMinC', 'tMinTs', 'radiationLike',
];

export function nightsToCsv(nights: readonly NightRow[]): string {
  const lines = nights.map((n) => NIGHT_COLUMNS.map((c) => String(n[c])).join(','));
  return `${NIGHT_COLUMNS.join(',')}\n${lines.join('\n')}\n`;
}

export function parseNightsCsv(text: string): NightRow[] {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const cols = header!.split(',');
  if (cols.join(',') !== NIGHT_COLUMNS.join(',')) throw new Error('nights CSV header does not match NIGHT_COLUMNS');
  const strings = new Set<keyof NightRow>(['evening', 'winter', 'sunsetTs', 'sunriseTs', 'tMinTs']);
  return lines.map((line) => {
    const cells = line.split(',');
    const row = Object.fromEntries(
      NIGHT_COLUMNS.map((c, i) => {
        const cell = cells[i] ?? '';
        if (c === 'radiationLike') return [c, cell === 'true'];
        return [c, strings.has(c) ? cell : Number(cell)];
      }),
    );
    return row as unknown as NightRow;
  });
}

export interface NightsSummary {
  nights: number;
  excluded: number;
  winters: string[];
  radiationLikeNights: number;
  minTempC: number;
  shareAtOrBelow: Record<'4' | '2' | '0', number>;
  countAtOrBelow: Record<'4' | '2' | '0', number>;
}

export function summariseNights(nights: readonly NightRow[], excluded: number): NightsSummary {
  const count = (t: number) => nights.filter((n) => n.tMinC <= t).length;
  const share = (t: number) => round2(nights.length === 0 ? 0 : count(t) / nights.length);
  return {
    nights: nights.length,
    excluded,
    winters: [...new Set(nights.map((n) => n.winter))].sort(),
    radiationLikeNights: nights.filter((n) => n.radiationLike).length,
    minTempC: Math.min(...nights.map((n) => n.tMinC)),
    shareAtOrBelow: { '4': share(4), '2': share(2), '0': share(0) },
    countAtOrBelow: { '4': count(4), '2': count(2), '0': count(0) },
  };
}
