import { z } from 'zod';
import { RISK_LEVELS } from '@pala/core';

/**
 * The alert draft: the agent's structured output, and the template generator's output. The
 * validator (validate.ts) checks it against the snapshot before anything is shown or sent.
 */
export const AlertDraftSchema = z.object({
  severity: z.enum(RISK_LEVELS).describe('Must equal the confirmed risk level from get_prediction'),
  headlineHi: z.string().min(1).max(120).describe('Short Hindi headline in Devanagari'),
  bodyHi: z.string().min(1).max(700).describe('Hindi body: expected minimum, range and time, then the cited actions'),
  headlineEn: z.string().min(1).max(120),
  bodyEn: z.string().min(1).max(700),
  advisoryIds: z.array(z.string()).max(4).describe('Ids of the advisories used, exactly as returned by lookup_advisories'),
  askKvk: z.boolean().describe('True when no cited advisory applies and the farmer should contact the local KVK'),
  uncertaintyNoteHi: z.string().max(200).optional(),
  uncertaintyNoteEn: z.string().max(200).optional(),
});
export type AlertDraft = z.output<typeof AlertDraftSchema>;
