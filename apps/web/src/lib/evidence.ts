import { z } from 'zod';

/**
 * The evidence page renders only what `npm run evidence` generated (docs/evidence/summary.json).
 * Nothing here is typed by hand: every number on the page comes through these functions, and
 * the wording follows docs/CLAIMS.md.
 */

const SkillRow = z.object({ cutoffH: z.number(), n: z.number(), maeModelC: z.number(), maeBaselineC: z.number(), skill: z.number() });
const CoverageRow = z.object({
  cutoffH: z.number(),
  n: z.number(),
  covered: z.number(),
  rate: z.number(),
  belowRate: z.number(),
  aboveRate: z.number(),
  meanWidthC: z.number(),
});

export const EvidenceSummarySchema = z.object({
  generatedAt: z.string(),
  gitRevision: z.string(),
  modelsVersion: z.string(),
  site: z.string(),
  testWinters: z.array(z.string()),
  testNights: z.number(),
  truth: z.string(),
  caveat: z.string(),
  skillVsForecastDayAhead: z.array(SkillRow).min(1),
  skillVsForecastStitched: z.array(SkillRow).min(1),
  coverageByHour: z.array(CoverageRow).min(1),
  eventsAtOrBelow: z.record(z.string(), z.number()),
});
export type EvidenceSummary = z.output<typeof EvidenceSummarySchema>;

export interface EvidenceRow {
  cutoffH: number;
  n: number;
  pala: number;
  dayAhead: number;
  /** Skill against the day-ahead forecast, as a whole percentage (positive: Pala better). */
  skillPct: number;
  stitchedN: number | undefined;
  stitched: number | undefined;
  stitchedPala: number | undefined;
  stitchedSkillPct: number | undefined;
  coverage: { covered: number; n: number; pct: number; colderPct: number; widthC: number } | undefined;
}

export interface EvidenceHighlights {
  first: EvidenceRow;
  last: EvidenceRow;
  /** First cutoff from which Pala beats the stitched (fresher) forecast and stays ahead. */
  aheadOfStitchedFromH: number | undefined;
  pooledCoverage: { covered: number; n: number; pct: number };
  maxColderPct: number;
  events: { thresholdC: number; nights: number }[];
}

const pct = (x: number) => Math.round(x * 100);

export function evidenceRows(s: EvidenceSummary): EvidenceRow[] {
  return s.skillVsForecastDayAhead.map((d) => {
    const st = s.skillVsForecastStitched.find((r) => r.cutoffH === d.cutoffH);
    const cov = s.coverageByHour.find((r) => r.cutoffH === d.cutoffH);
    return {
      cutoffH: d.cutoffH,
      n: d.n,
      pala: d.maeModelC,
      dayAhead: d.maeBaselineC,
      skillPct: pct(d.skill),
      stitchedN: st?.n,
      stitched: st?.maeBaselineC,
      stitchedPala: st?.maeModelC,
      stitchedSkillPct: st ? pct(st.skill) : undefined,
      coverage: cov ? { covered: cov.covered, n: cov.n, pct: pct(cov.rate), colderPct: pct(cov.belowRate), widthC: cov.meanWidthC } : undefined,
    };
  });
}

export function evidenceHighlights(s: EvidenceSummary): EvidenceHighlights {
  const rows = evidenceRows(s);
  const stitched = [...s.skillVsForecastStitched].sort((a, b) => a.cutoffH - b.cutoffH);
  let aheadFrom: number | undefined;
  for (let i = stitched.length - 1; i >= 0 && stitched[i]!.skill > 0; i--) aheadFrom = stitched[i]!.cutoffH;
  const covered = s.coverageByHour.reduce((a, r) => a + r.covered, 0);
  const n = s.coverageByHour.reduce((a, r) => a + r.n, 0);
  return {
    first: rows[0]!,
    last: rows.at(-1)!,
    aheadOfStitchedFromH: aheadFrom,
    pooledCoverage: { covered, n, pct: n > 0 ? pct(covered / n) : 0 },
    maxColderPct: Math.max(...s.coverageByHour.map((r) => pct(r.belowRate))),
    events: Object.entries(s.eventsAtOrBelow)
      .map(([t, nights]) => ({ thresholdC: Number(t), nights }))
      .sort((a, b) => a.thresholdC - b.thresholdC),
  };
}
