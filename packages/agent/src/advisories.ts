import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { RISK_LEVELS } from '@pala/core';

/**
 * The cited advisory table: the ONLY source of actions Pala may recommend. The agent selects and
 * phrases entries; it never invents agronomy. Every entry carries its source, the exact source
 * sentence, its region, and how (and whether) it was verified.
 */

const DEVANAGARI = /[\u0900-\u097F]/;

export const AdvisorySourceSchema = z.object({
  type: z.enum(['government-bulletin', 'university', 'news']),
  title: z.string().min(1),
  publisher: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  section: z.string().min(1),
  url: z.url(),
  archivedUrl: z.url().optional(),
});

export const AdvisorySchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  crops: z.array(z.string().min(1)).min(1),
  /** State or sub-region the advice was issued for; lookups never serve another region's advice. */
  region: z.string().min(1),
  triggers: z.array(z.enum(RISK_LEVELS)).min(1),
  actionEn: z.string().min(10).max(240),
  actionHi: z.string().min(5).max(240).refine((s) => DEVANAGARI.test(s), { message: 'actionHi must be in Devanagari script' }),
  /** The exact sentence from the source (short quotation with citation). */
  quote: z.string().min(10),
  source: AdvisorySourceSchema,
  verification: z.object({
    /** The quote was found verbatim in the source text. */
    quoteMatched: z.boolean(),
    checkedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    method: z.string().min(1),
    /** A person has read the entry, the Hindi, and its fit for the crop stage and region. */
    humanReviewed: z.boolean(),
  }),
  caveats: z.string().min(1),
});
export type Advisory = z.output<typeof AdvisorySchema>;

export const AdvisoryTableSchema = z
  .object({ version: z.string().min(1), advisories: z.array(AdvisorySchema).min(1) })
  .refine((t) => new Set(t.advisories.map((a) => a.id)).size === t.advisories.length, { message: 'advisory ids must be unique' });

export function parseAdvisoryTable(json: unknown): Advisory[] {
  return AdvisoryTableSchema.parse(json).advisories;
}

export const DEFAULT_ADVISORIES_PATH = new URL('../data/advisories.json', import.meta.url);

export function loadAdvisories(path: string | URL = DEFAULT_ADVISORIES_PATH): Advisory[] {
  return parseAdvisoryTable(JSON.parse(readFileSync(path, 'utf8')));
}

export interface AdvisoryQuery {
  crop: string;
  risk: (typeof RISK_LEVELS)[number];
  region: string;
  /** Only entries whose quote was matched in the source (default true). */
  requireQuoteMatch?: boolean;
}

/**
 * Entries for a crop, risk level and region. An unknown crop or region returns an empty list:
 * the caller must then fall back to "contact your local Krishi Vigyan Kendra", never improvise.
 */
export function lookupAdvisories(table: readonly Advisory[], q: AdvisoryQuery): Advisory[] {
  const requireMatch = q.requireQuoteMatch ?? true;
  return table.filter(
    (a) => a.crops.includes(q.crop) && a.triggers.includes(q.risk) && a.region === q.region && (!requireMatch || a.verification.quoteMatched),
  );
}
