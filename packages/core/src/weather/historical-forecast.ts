import type { Site } from '../sites';
import { type FetchOptions, HourlyResponseSchema, buildUrl, getJson, zipHourly } from './openmeteo';

/**
 * One archived forecast hour. Temperature is always present; the other variables may be null
 * because the day-ahead archive keeps only temperature for older winters.
 */
export interface ForecastArchiveRow {
  ts: string;
  tempC: number;
  rhPct: number | null;
  dewC: number | null;
  cloudPct: number | null;
  windKmh: number | null;
}

/**
 * Archived forecasts, used as the honest "what the forecast said" baseline (never ERA5 itself):
 * - `prev-day1`: Open-Meteo Previous Runs API, values from the run issued about one day earlier
 *   (lead roughly 24-48 h: somewhat harder than an evening forecast for the coming night).
 * - `hist`: Open-Meteo Historical Forecast API, stitched from the first hours of consecutive
 *   runs (lead roughly 0-6 h: somewhat easier than an evening forecast).
 * Together they bracket a real evening forecast.
 */
export type ForecastProduct = 'prev-day1' | 'hist';

const BASE: Record<ForecastProduct, string> = {
  'prev-day1': 'https://previous-runs-api.open-meteo.com/v1/forecast',
  hist: 'https://historical-forecast-api.open-meteo.com/v1/forecast',
};
const BASE_VARS = ['temperature_2m', 'relative_humidity_2m', 'dew_point_2m', 'cloud_cover', 'wind_speed_10m'] as const;
const suffix = (product: ForecastProduct) => (product === 'prev-day1' ? '_previous_day1' : '');
const varsFor = (product: ForecastProduct) => BASE_VARS.map((v) => `${v}${suffix(product)}`);

export function historicalForecastUrl(product: ForecastProduct, site: Pick<Site, 'lat' | 'lon'>, startDate: string, endDate: string): string {
  return buildUrl(BASE[product], {
    latitude: site.lat,
    longitude: site.lon,
    start_date: startDate,
    end_date: endDate,
    hourly: varsFor(product).join(','),
    timezone: 'GMT',
  });
}

const numOrNull = (v: unknown): number | null => (typeof v === 'number' ? v : null);

/** Parses either product; an hour is kept whenever its temperature is present. */
export function parseHistoricalForecast(product: ForecastProduct, json: unknown): { rows: ForecastArchiveRow[]; missingHours: number } {
  const vars = varsFor(product);
  const records = zipHourly(HourlyResponseSchema.parse(json), vars);
  const [t, rh, dew, cloud, wind] = vars as [string, string, string, string, string];
  const withTemp = records.filter((r) => typeof r[t] === 'number');
  return {
    rows: withTemp.map((r) => ({
      ts: r.ts,
      tempC: r[t] as number,
      rhPct: numOrNull(r[rh]),
      dewC: numOrNull(r[dew]),
      cloudPct: numOrNull(r[cloud]),
      windKmh: numOrNull(r[wind]),
    })),
    missingHours: records.length - withTemp.length,
  };
}

export async function fetchHistoricalForecast(
  product: ForecastProduct,
  site: Pick<Site, 'lat' | 'lon'>,
  startDate: string,
  endDate: string,
  opts: FetchOptions = {},
): Promise<{ rows: ForecastArchiveRow[]; missingHours: number }> {
  return parseHistoricalForecast(product, await getJson(historicalForecastUrl(product, site, startDate, endDate), opts));
}

const FORECAST_CSV_HEADER = 'ts,tempC,rhPct,dewC,cloudPct,windKmh';
const cell = (v: number | null) => (v === null ? '' : String(v));

/** CSV for archived forecasts; empty cells mean "not archived". */
export function toForecastArchiveCsv(rows: readonly ForecastArchiveRow[], comment?: string): string {
  const lines = rows.map((r) => [r.ts, r.tempC, cell(r.rhPct), cell(r.dewC), cell(r.cloudPct), cell(r.windKmh)].join(','));
  return `${comment ? `# ${comment}\n` : ''}${FORECAST_CSV_HEADER}\n${lines.join('\n')}${lines.length ? '\n' : ''}`;
}

export function parseForecastArchiveCsv(text: string): ForecastArchiveRow[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  if (lines[0] !== FORECAST_CSV_HEADER) throw new Error(`forecast CSV header must be: ${FORECAST_CSV_HEADER}`);
  const parseCell = (s: string | undefined) => (s === undefined || s === '' ? null : Number(s));
  return lines.slice(1).map((line, i) => {
    const [ts, temp, rh, dew, cloud, wind] = line.split(',');
    const tempC = Number(temp);
    if (!ts || !Number.isFinite(tempC)) throw new Error(`forecast CSV row ${i + 2} is invalid`);
    return { ts: new Date(ts).toISOString(), tempC, rhPct: parseCell(rh), dewC: parseCell(dew), cloudPct: parseCell(cloud), windKmh: parseCell(wind) };
  });
}
