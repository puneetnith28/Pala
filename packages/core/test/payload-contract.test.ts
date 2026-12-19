import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ReadingSchema } from '../src/types';

const docPath = fileURLToPath(new URL('../../../docs/PAYLOAD.md', import.meta.url));

describe('payload contract', () => {
  it('the documented example payload satisfies ReadingSchema', () => {
    const doc = readFileSync(docPath, 'utf8');
    const block = /```json\n([\s\S]*?)```/.exec(doc)?.[1];
    expect(block, 'PAYLOAD.md must contain a json example').toBeDefined();
    expect(ReadingSchema.safeParse(JSON.parse(block!)).success).toBe(true);
  });

  it('the firmware JSON shape (seconds precision, no humidity) satisfies ReadingSchema', () => {
    // Mirrors the snprintf format in firmware/pala_probe_v1/pala_probe_v1.ino.
    const firmwareBody =
      '{"v":1,"deviceId":"pala-dev-1","ts":"2026-12-19T18:30:00Z","seq":7,"tempC":7.31,' +
      '"heightCm":50,"fwVersion":"1.0.0","source":"sensor","quality":[]}';
    const parsed = ReadingSchema.parse(JSON.parse(firmwareBody));
    expect(parsed.ts).toBe('2026-12-19T18:30:00.000Z');
    expect(parsed.rhPct).toBeUndefined();
  });
});
