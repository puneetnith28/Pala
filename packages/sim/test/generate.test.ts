import { describe, expect, it } from 'vitest';
import { ReadingSchema } from '@pala/core';
import { generateNight } from '../src/generate';
import { runEmissions, stdoutSink } from '../src/runner';
import { SCENARIO_IDS, type ScenarioId } from '../src/scenarios';
import { createRng } from '../src/prng';

const START = '2026-12-18T12:00:00.000Z';
const NIGHT = 810;

const night = (scenario: ScenarioId, seed = 7) =>
  generateNight({ scenario, startTs: START, durationMin: NIGHT, seed, deviceId: 'sim-farrukhabad' });

const temps = (scenario: ScenarioId) => night(scenario).map((e) => e.payload.tempC as number);

describe('createRng', () => {
  it('is deterministic for a seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    expect([a.next(), a.next(), a.gaussian(1)]).toEqual([b.next(), b.next(), b.gaussian(1)]);
  });
});

describe('generateNight', () => {
  it('produces identical output for the same seed and different output for another', () => {
    expect(night('calm-clear-frost', 3)).toEqual(night('calm-clear-frost', 3));
    expect(night('calm-clear-frost', 3)).not.toEqual(night('calm-clear-frost', 4));
  });

  it('emits one reading per simulated minute with correct timestamps and source', () => {
    const e = night('calm-clear-frost');
    expect(e).toHaveLength(NIGHT + 1);
    expect(e[0]!.payload.ts).toBe(START);
    expect(e[60]!.payload.ts).toBe('2026-12-18T13:00:00.000Z');
    expect(e.every((x) => x.payload.source === 'simulator')).toBe(true);
  });

  it('frost scenario cools from evening to about -1 C by dawn', () => {
    const t = temps('calm-clear-frost');
    expect(t[0]).toBeGreaterThan(11);
    expect(t.at(-1)!).toBeGreaterThan(-2);
    expect(t.at(-1)!).toBeLessThan(0);
  });

  it('cloudy scenario stays above 6 C and windy stays above 4 C', () => {
    expect(Math.min(...temps('cloudy-mild'))).toBeGreaterThan(6);
    expect(Math.min(...temps('windy-no-frost'))).toBeGreaterThan(4);
  });

  it('every scenario except sensor-glitch yields schema-valid payloads', () => {
    for (const id of SCENARIO_IDS.filter((s) => s !== 'sensor-glitch')) {
      expect(night(id).every((e) => ReadingSchema.safeParse(e.payload).success), id).toBe(true);
    }
  });

  it('sensor-glitch emits -127 and 85.0 faults (rejected by the schema) and a spike', () => {
    const e = night('sensor-glitch');
    const invalid = e.filter((x) => !ReadingSchema.safeParse(x.payload).success).map((x) => x.payload.tempC);
    expect(invalid).toEqual([-127, 85, -127]);
    const calm = night('calm-clear-frost');
    expect((e[300]!.payload.tempC as number) - (calm[300]!.payload.tempC as number)).toBeCloseTo(6, 1);
  });

  it('wifi-dropout delays a 90-minute block and sends it in original order after the gap', () => {
    const e = night('wifi-dropout');
    const delayed = e.filter((x) => x.emitMinute === 270 && (x.payload.seq as number) < 270);
    expect(delayed).toHaveLength(90);
    expect(delayed.map((x) => x.payload.seq)).toEqual(Array.from({ length: 90 }, (_, i) => 180 + i));
    const emitOrder = e.map((x) => x.emitMinute);
    expect(emitOrder).toEqual([...emitOrder].sort((a, b) => a - b));
  });
});

describe('runEmissions', () => {
  it('paces by speed using simulated emission minutes', async () => {
    let clock = 0;
    const waits: number[] = [];
    const summary = await runEmissions(night('calm-clear-frost').slice(0, 3), {
      speed: 60,
      sink: async () => 202,
      nowMs: () => clock,
      sleep: async (ms) => {
        waits.push(ms);
        clock += ms;
      },
    });
    expect(waits).toEqual([1000, 1000]);
    expect(summary).toEqual({ sent: 3, byStatus: { '202': 3 } });
  });

  it('runs a full dry-run night without pacing in well under a minute', async () => {
    const lines: string[] = [];
    const started = Date.now();
    const summary = await runEmissions(night('calm-clear-frost'), { speed: Infinity, sink: stdoutSink((l) => lines.push(l)) });
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(summary.sent).toBe(NIGHT + 1);
    expect(JSON.parse(lines[0]!).source).toBe('simulator');
  });

  it('rejects a non-positive speed', async () => {
    await expect(runEmissions([], { speed: 0, sink: async () => 200 })).rejects.toThrow(RangeError);
  });
});
