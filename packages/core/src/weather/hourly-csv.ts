import { z } from 'zod';
import { UtcTimestampSchema } from '../types';
import type { HourlyWeather } from './archive';

/**
 * Strict parser for the hourly weather CSV used by the archive downloads and the replay engine
 * (columns: ts,tempC,rhPct,dewC,cloudPct,windKmh; ts in UTC ISO-8601; `#` lines are comments).
 */

export const HOURLY_CSV_COLUMNS = ['ts', 'tempC', 'rhPct', 'dewC', 'cloudPct', 'windKmh'] as const;

const HourlyRowSchema = z.object({
  ts: UtcTimestampSchema,
  tempC: z.number().finite().min(-40).max(60),
  rhPct: z.number().finite().min(0).max(100),
  dewC: z.number().finite(),
  cloudPct: z.number().finite().min(0).max(100),
  windKmh: z.number().finite().min(0),
});

export class HourlyCsvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HourlyCsvError';
  }
}

/** Parses and validates CSV text; rows are returned sorted by time, with duplicates rejected. */
export function parseHourlyCsv(text: string): HourlyWeather[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0 && !l.startsWith('#'));
  const header = lines[0]?.split(',').map((h) => h.trim());
  if (!header || HOURLY_CSV_COLUMNS.some((c, i) => header[i] !== c)) {
    throw new HourlyCsvError(`CSV header must be: ${HOURLY_CSV_COLUMNS.join(',')}`);
  }
  const rows = lines.slice(1).map((line, i) => {
    const cells = line.split(',');
    const record = Object.fromEntries(
      HOURLY_CSV_COLUMNS.map((col, j) => [col, col === 'ts' ? cells[j]?.trim() : Number(cells[j])]),
    );
    const parsed = HourlyRowSchema.safeParse(record);
    if (!parsed.success) throw new HourlyCsvError(`CSV row ${i + 2} is invalid: ${parsed.error.issues[0]?.message}`);
    return parsed.data;
  });
  const sorted = [...rows].sort((a, b) => a.ts.localeCompare(b.ts));
  const duplicate = sorted.find((r, i) => i > 0 && r.ts === sorted[i - 1]!.ts);
  if (duplicate) throw new HourlyCsvError(`CSV has a duplicate timestamp: ${duplicate.ts}`);
  return sorted;
}
