import { z } from 'zod';

export const SiteSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  role: z.enum(['primary', 'secondary']),
  crop: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  tz: z.literal('Asia/Kolkata'),
  fieldId: z.string().min(1),
  /** Agromet bulletin section whose advice applies to this site (see docs/SITE.md). */
  advisoryRegion: z.string().min(1),
});
export type Site = z.output<typeof SiteSchema>;

export const SitesFileSchema = z
  .object({ sites: z.array(SiteSchema).min(1) })
  .refine((f) => f.sites.filter((s) => s.role === 'primary').length === 1, { message: 'exactly one primary site is required' })
  .refine((f) => new Set(f.sites.map((s) => s.id)).size === f.sites.length, { message: 'site ids must be unique' });

/** Validates parsed `data/sites.json` content. */
export function parseSites(json: unknown): Site[] {
  return SitesFileSchema.parse(json).sites;
}

export function findSite(sites: readonly Site[], id: string): Site {
  const site = sites.find((s) => s.id === id);
  if (!site) throw new Error(`Unknown site "${id}". Known: ${sites.map((s) => s.id).join(', ')}`);
  return site;
}
