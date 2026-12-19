import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ReadingSchema } from '@pala/core';
import { REPLAY_NOTE, ReplayCsvError, buildReplay, parseHourlyCsv } from '../src/replay';

const csv = readFileSync(fileURLToPath(new URL('./fixtures/sample-night.csv', import.meta.url)), 'utf8');

describe('parseHourlyCsv', () => {
  it('parses and validates rows, skipping comments', () => {
    const rows = parseHourlyCsv(csv);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual({ ts: '2023-01-16T12:00:00.000Z', tempC: 12, rhPct: 60, dewC: 4.4, cloudPct: 5, windKmh: 3 });
  });

  it('rejects a wrong header, an invalid value and duplicate timestamps', () => {
    expect(() => parseHourlyCsv('time,temp\n')).toThrow(ReplayCsvError);
    expect(() => parseHourlyCsv('ts,tempC,rhPct,dewC,cloudPct,windKmh\n2023-01-16T12:00:00Z,abc,60,4,5,3')).toThrow(/row 2/);
    const dup = 'ts,tempC,rhPct,dewC,cloudPct,windKmh\n2023-01-16T12:00:00Z,1,60,0,5,3\n2023-01-16T12:00:00Z,1,60,0,5,3';
    expect(() => parseHourlyCsv(dup)).toThrow(/duplicate/);
  });
});

describe('buildReplay', () => {
  const rows = parseHourlyCsv(csv);
  const replay = buildReplay({ rows, deviceId: 'replay-farrukhabad' });

  it('interpolates hourly values to one-minute readings labelled replay', () => {
    const at = (iso: string) => replay.find((e) => e.payload.ts === iso)!.payload;
    expect(at('2023-01-16T12:30:00.000Z').tempC).toBe(10.5);
    expect(at('2023-01-16T12:30:00.000Z').quality).toEqual(['interpolated']);
    expect(at('2023-01-16T13:00:00.000Z').quality).toEqual([]);
    expect(replay.every((e) => e.payload.source === 'replay' && e.payload.note === REPLAY_NOTE)).toBe(true);
  });

  it('does not invent readings across a gap longer than one hour', () => {
    const tsList = replay.map((e) => e.payload.ts);
    expect(tsList).toContain('2023-01-16T14:00:00.000Z');
    expect(tsList).not.toContain('2023-01-16T14:01:00.000Z');
    expect(tsList).toContain('2023-01-16T16:00:00.000Z');
    expect(replay).toHaveLength(60 + 60 + 1 + 1);
  });

  it('produces schema-valid payloads with emission minutes following data time', () => {
    expect(replay.every((e) => ReadingSchema.safeParse(e.payload).success)).toBe(true);
    expect(replay.at(-1)!.emitMinute).toBe(240);
  });

  it('honours an inclusive time window', () => {
    const windowed = buildReplay({ rows, deviceId: 'replay-x', fromTs: '2023-01-16T12:30:00Z', toTs: '2023-01-16T13:00:00Z' });
    expect(windowed).toHaveLength(31);
    expect(windowed[0]!.emitMinute).toBe(0);
    expect(windowed[0]!.payload.seq).toBe(0);
  });
});
