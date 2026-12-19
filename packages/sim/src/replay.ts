import { z } from 'zod';
import { PAYLOAD_VERSION, UtcTimestampSchema, type ReadingInput } from '@pala/core';
import type { Emission } from './generate';

/**
 * Replay of historic nights from hourly CSV (columns: ts,tempC,rhPct,dewC,cloudPct,windKmh;
 * ts in UTC ISO-8601). Hourly values are linearly interpolated to one-minute readings, which
 * are tagged `interpolated`. Data is ERA5 reanalysis for a grid cell, never a field sensor.
 */

export const REPLAY_CSV_COLUMNS = ['ts', 'tempC', 'rhPct', 'dewC', 'cloudPct', 'windKmh'] as const;
export const REPLAY_NOTE = 'ERA5 reanalysis via Open-Meteo, interpolated from hourly';
const MINUTES_PER_HOUR = 60;
const MS_PER_MINUTE = 60_000;

const HourlyRowSchema = z.object({
  ts: UtcTimestampSchema,
  tempC: z.number().finite().min(-40).max(60),
  rhPct: z.number().finite().min(0).max(100),
  dewC: z.number().finite(),
  cloudPct: z.number().finite().min(0).max(100),
  windKmh: z.number().finite().min(0),
});
export type HourlyRow = z.output<typeof HourlyRowSchema>;

export class ReplayCsvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReplayCsvError';
  }
}

/** Parses and validates replay CSV text; rows are returned sorted by time without duplicates. */
export function parseHourlyCsv(text: string): HourlyRow[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0 && !l.startsWith('#'));
  const header = lines[0]?.split(',').map((h) => h.trim());
  if (!header || REPLAY_CSV_COLUMNS.some((c, i) => header[i] !== c)) {
    throw new ReplayCsvError(`CSV header must be: ${REPLAY_CSV_COLUMNS.join(',')}`);
  }
  const rows = lines.slice(1).map((line, i) => {
    const cells = line.split(',');
    const record = Object.fromEntries(
      REPLAY_CSV_COLUMNS.map((col, j) => [col, col === 'ts' ? cells[j]?.trim() : Number(cells[j])]),
    );
    const parsed = HourlyRowSchema.safeParse(record);
    if (!parsed.success) throw new ReplayCsvError(`CSV row ${i + 2} is invalid: ${parsed.error.issues[0]?.message}`);
    return parsed.data;
  });
  const sorted = [...rows].sort((a, b) => a.ts.localeCompare(b.ts));
  const duplicate = sorted.find((r, i) => i > 0 && r.ts === sorted[i - 1]!.ts);
  if (duplicate) throw new ReplayCsvError(`CSV has a duplicate timestamp: ${duplicate.ts}`);
  return sorted;
}

export interface ReplayOptions {
  rows: readonly HourlyRow[];
  deviceId: string;
  /** Inclusive window in UTC; defaults to the full CSV range. */
  fromTs?: string;
  toTs?: string;
  heightCm?: number;
}

const lerp = (a: number, b: number, f: number): number => a + (b - a) * f;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Builds one-minute replay readings. Interpolation happens only between rows exactly one hour
 * apart; longer gaps produce no readings rather than invented values.
 */
export function buildReplay(opts: ReplayOptions): Emission[] {
  const fromMs = opts.fromTs ? Date.parse(opts.fromTs) : Number.NEGATIVE_INFINITY;
  const toMs = opts.toTs ? Date.parse(opts.toTs) : Number.POSITIVE_INFINITY;
  const minutes: { tsMs: number; tempC: number; rhPct: number; interpolated: boolean }[] = [];

  opts.rows.forEach((row, i) => {
    const startMs = Date.parse(row.ts);
    minutes.push({ tsMs: startMs, tempC: row.tempC, rhPct: row.rhPct, interpolated: false });
    const nextRow = opts.rows[i + 1];
    if (!nextRow || Date.parse(nextRow.ts) - startMs !== MINUTES_PER_HOUR * MS_PER_MINUTE) return;
    for (let m = 1; m < MINUTES_PER_HOUR; m++) {
      const f = m / MINUTES_PER_HOUR;
      minutes.push({
        tsMs: startMs + m * MS_PER_MINUTE,
        tempC: lerp(row.tempC, nextRow.tempC, f),
        rhPct: lerp(row.rhPct, nextRow.rhPct, f),
        interpolated: true,
      });
    }
  });

  const inWindow = minutes.filter((p) => p.tsMs >= fromMs && p.tsMs <= toMs);
  const firstMs = inWindow[0]?.tsMs ?? 0;
  return inWindow.map((p, seq): Emission => {
    const payload: ReadingInput = {
      v: PAYLOAD_VERSION,
      deviceId: opts.deviceId,
      ts: new Date(p.tsMs).toISOString(),
      seq,
      tempC: round2(p.tempC),
      rhPct: round2(p.rhPct),
      heightCm: opts.heightCm ?? 200,
      fwVersion: 'replay-1',
      source: 'replay',
      quality: p.interpolated ? ['interpolated'] : [],
      note: REPLAY_NOTE,
    };
    return { emitMinute: Math.round((p.tsMs - firstMs) / MS_PER_MINUTE), payload };
  });
}
