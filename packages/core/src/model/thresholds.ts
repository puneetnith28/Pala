import { z } from 'zod';
import type { RiskLevel } from '../types';

/**
 * Crop thresholds and the instantaneous risk rule. Thresholds apply to the predicted MINIMUM AIR
 * TEMPERATURE AT THE PROBE (its recorded height), not to leaf or ground temperature.
 */

export const CropThresholdSchema = z
  .object({
    crop: z.string().min(1),
    /** At or below this predicted minimum the night deserves attention (degrees C). */
    watchC: z.number().finite(),
    /** At or below this predicted minimum, protective action is advised (degrees C). */
    dangerC: z.number().finite(),
    /** Where the numbers come from; 'UNVERIFIED placeholder' until checked against an agronomic source. */
    source: z.string().min(1),
    verified: z.boolean(),
  })
  .refine((t) => t.dangerC < t.watchC, { message: 'dangerC must be below watchC' });
export type CropThreshold = z.output<typeof CropThresholdSchema>;

/**
 * Placeholder values, deliberately conservative for air temperature at about 0.5-2 m: on clear,
 * calm nights plant surfaces can be several degrees colder than the air, so frost on leaves can
 * form while the air is still above 0 C. NOT VERIFIED. They must be checked against an ICAR or
 * state agricultural university source before being presented as advice.
 */
export const DEFAULT_THRESHOLDS: Readonly<Record<string, CropThreshold>> = Object.freeze({
  potato: { crop: 'potato', watchC: 4, dangerC: 2, source: 'UNVERIFIED placeholder (see docs/THRESHOLDS.md)', verified: false },
});

export function thresholdsFor(crop: string, table: Readonly<Record<string, CropThreshold>> = DEFAULT_THRESHOLDS): CropThreshold {
  const t = table[crop];
  if (!t) throw new Error(`No thresholds configured for crop "${crop}"`);
  return CropThresholdSchema.parse(t);
}

export interface RiskInput {
  predictedMinC: number | null;
  bandLowC: number | null;
}

/**
 * Instantaneous risk for one prediction run:
 * - UNKNOWN when there is no prediction;
 * - DANGER when the predicted minimum is at or below `dangerC`;
 * - WATCH when the predicted minimum is at or below `watchC`, or the cold end of the band
 *   reaches `dangerC`;
 * - GREEN otherwise.
 * Hysteresis (how a level is confirmed over runs) is applied separately, in one place only.
 */
export function classifyRiskInstant(input: RiskInput, t: CropThreshold): RiskLevel {
  if (input.predictedMinC === null) return 'UNKNOWN';
  if (input.predictedMinC <= t.dangerC) return 'DANGER';
  if (input.predictedMinC <= t.watchC) return 'WATCH';
  if (input.bandLowC !== null && input.bandLowC <= t.dangerC) return 'WATCH';
  return 'GREEN';
}
