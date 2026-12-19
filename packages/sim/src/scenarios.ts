/**
 * Scripted night scenarios. Each defines a smooth "true" air temperature and humidity as a
 * function of hours since sunset, plus optional sensor faults. Curves are plausible shapes for
 * demos and pipeline tests only. They are never used to train or evaluate the model (the
 * backtest uses real historic data).
 */

export const SCENARIO_IDS = [
  'calm-clear-frost',
  'cloudy-mild',
  'windy-no-frost',
  'sensor-glitch',
  'wifi-dropout',
  'sensor-offline',
] as const;
export type ScenarioId = (typeof SCENARIO_IDS)[number];

export interface CoolingShape {
  /** Temperature at sunset (degrees C). */
  t0: number;
  /** Asymptotic temperature the night tends towards (degrees C). */
  tInf: number;
  /** Time constant of the exponential decay (hours). */
  tauH: number;
  rhStart: number;
  rhEnd: number;
  /** Amplitude (degrees C) of slow turbulent mixing oscillation; 0 for calm nights. */
  mixingAmplitude: number;
}

export interface FaultPlan {
  /** Minutes (since start) at which a raw sensor fault value is emitted instead of a reading. */
  glitchAt?: ReadonlyArray<{ minute: number; valueC: number }>;
  /** Minutes at which a short upward spike is added to the true value. */
  spikeAt?: ReadonlyArray<{ minute: number; deltaC: number }>;
  /** A Wi-Fi outage: readings taken in this window are buffered and sent when it ends. */
  dropout?: { fromMinute: number; durationMin: number };
  /** The device stops reporting after this minute (power loss or probe failure). */
  stopAfterMinute?: number;
}

export interface Scenario {
  id: ScenarioId;
  description: string;
  shape: CoolingShape;
  faults: FaultPlan;
}

const FROST_SHAPE: CoolingShape = { t0: 13, tInf: -1.5, tauH: 4, rhStart: 60, rhEnd: 98, mixingAmplitude: 0 };

export const SCENARIOS: Readonly<Record<ScenarioId, Scenario>> = Object.freeze({
  'calm-clear-frost': {
    id: 'calm-clear-frost',
    description: 'Clear sky, no wind, steady cooling to about -1 C by dawn',
    shape: FROST_SHAPE,
    faults: {},
  },
  'cloudy-mild': {
    id: 'cloudy-mild',
    description: 'Cloud cover, slow cooling, stays above 6 C',
    shape: { t0: 14, tInf: 8.5, tauH: 5, rhStart: 70, rhEnd: 88, mixingAmplitude: 0.1 },
    faults: {},
  },
  'windy-no-frost': {
    id: 'windy-no-frost',
    description: 'Wind keeps the air mixed; minimum around 5-6 C',
    shape: { t0: 12, tInf: 5, tauH: 6, rhStart: 55, rhEnd: 75, mixingAmplitude: 0.4 },
    faults: {},
  },
  'sensor-glitch': {
    id: 'sensor-glitch',
    description: 'Frost night with -127 and 85.0 sensor faults and one short spike',
    shape: FROST_SHAPE,
    faults: {
      glitchAt: [
        { minute: 95, valueC: -127 },
        { minute: 240, valueC: 85 },
        { minute: 410, valueC: -127 },
      ],
      spikeAt: [{ minute: 300, deltaC: 6 }],
    },
  },
  'wifi-dropout': {
    id: 'wifi-dropout',
    description: '90-minute Wi-Fi gap; on reconnect the live reading is sent first, then the buffered backlog arrives late',
    shape: FROST_SHAPE,
    faults: { dropout: { fromMinute: 180, durationMin: 90 } },
  },
  'sensor-offline': {
    id: 'sensor-offline',
    description: 'Frost night where the device stops reporting after four hours',
    shape: FROST_SHAPE,
    faults: { stopAfterMinute: 240 },
  },
});

export function isScenarioId(value: string): value is ScenarioId {
  return (SCENARIO_IDS as readonly string[]).includes(value);
}

/** Smooth true temperature at `hours` since sunset (exponential decay plus optional mixing). */
export function trueTemperature(shape: CoolingShape, hours: number): number {
  const decay = shape.tInf + (shape.t0 - shape.tInf) * Math.exp(-hours / shape.tauH);
  const mixing = shape.mixingAmplitude * Math.sin((2 * Math.PI * hours) / 1.5);
  return decay + mixing;
}

/** Relative humidity rising roughly as the air cools, clamped to [0, 100]. */
export function trueHumidity(shape: CoolingShape, hours: number, nightHours: number): number {
  const frac = Math.min(1, Math.max(0, hours / nightHours));
  const rh = shape.rhStart + (shape.rhEnd - shape.rhStart) * Math.sqrt(frac);
  return Math.min(100, Math.max(0, rh));
}
