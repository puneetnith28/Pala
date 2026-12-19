import { PAYLOAD_VERSION, addMinutes, type ReadingInput } from '@pala/core';
import { createRng } from './prng';
import { SCENARIOS, type ScenarioId, trueHumidity, trueTemperature } from './scenarios';

export interface GenerateOptions {
  scenario: ScenarioId;
  /** Sunset instant the night starts at (UTC ISO). Data time, independent of the wall clock. */
  startTs: string;
  /** Night length in minutes (sunset to sunrise). */
  durationMin: number;
  seed: number;
  deviceId: string;
  heightCm?: number;
  /** Standard deviation of measurement noise in degrees C. */
  noiseSdC?: number;
}

/** One emitted payload plus the simulated minute (since start) at which it is sent. */
export interface Emission {
  emitMinute: number;
  payload: ReadingInput;
}

const DEFAULT_NOISE_SD_C = 0.15;
const SIM_FW_VERSION = 'sim-1';

const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Generates a full night of payloads, one per simulated minute, sorted by emission time.
 * Pure and deterministic: the same options always produce identical output.
 */
export function generateNight(opts: GenerateOptions): Emission[] {
  const scenario = SCENARIOS[opts.scenario];
  const rng = createRng(opts.seed);
  const noiseSd = opts.noiseSdC ?? DEFAULT_NOISE_SD_C;
  const nightHours = opts.durationMin / 60;
  const glitches = new Map((scenario.faults.glitchAt ?? []).map((g) => [g.minute, g.valueC]));
  const spikes = new Map((scenario.faults.spikeAt ?? []).map((s) => [s.minute, s.deltaC]));
  const dropout = scenario.faults.dropout;

  const emissions = Array.from({ length: opts.durationMin + 1 }, (_, minute): Emission => {
    const hours = minute / 60;
    const noise = rng.gaussian(noiseSd);
    const humidityNoise = rng.gaussian(1);
    const glitch = glitches.get(minute);
    const tempC =
      glitch ?? round2(trueTemperature(scenario.shape, hours) + noise + (spikes.get(minute) ?? 0));
    const inDropout = dropout !== undefined && minute >= dropout.fromMinute && minute < dropout.fromMinute + dropout.durationMin;
    // On reconnect the live reading goes first and the backlog follows one minute later, so the
    // API sees genuinely out-of-order (late) data.
    const emitMinute = inDropout ? dropout.fromMinute + dropout.durationMin + 1 : minute;
    return {
      emitMinute,
      payload: {
        v: PAYLOAD_VERSION,
        deviceId: opts.deviceId,
        ts: addMinutes(opts.startTs, minute),
        seq: minute,
        tempC,
        rhPct: round2(Math.min(100, Math.max(0, trueHumidity(scenario.shape, hours, nightHours) + humidityNoise))),
        heightCm: opts.heightCm ?? 50,
        fwVersion: SIM_FW_VERSION,
        source: 'simulator',
        quality: [],
      },
    };
  });

  const stopAfter = scenario.faults.stopAfterMinute;
  const reported = stopAfter === undefined ? emissions : emissions.filter((e) => (e.payload.seq as number) <= stopAfter);
  // Stable sort by emission minute keeps buffered readings in their original order.
  return [...reported].sort((a, b) => a.emitMinute - b.emitMinute);
}
