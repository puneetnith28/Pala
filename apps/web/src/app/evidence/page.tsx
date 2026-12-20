import type { Metadata } from 'next';
import summaryJson from '../../../../../docs/evidence/summary.json';
import { LazyEvidenceChart } from '@/components/evidence-chart-lazy';
import { EvidenceSummarySchema, evidenceHighlights, evidenceRows } from '@/lib/evidence';

export const metadata: Metadata = { title: 'Evidence' };

// Parsed at build time: a drift between the generator and this page fails the build.
const summary = EvidenceSummarySchema.parse(summaryJson);
const rows = evidenceRows(summary);
const h = evidenceHighlights(summary);

const c = (n: number) => n.toFixed(2);

export default function EvidencePage() {
  return (
    <article className="grid grid-cols-[minmax(0,1fr)] gap-5" lang="en">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">What we tested</h1>
        <p className="mt-1 text-[var(--muted)]">
          A backtest on {summary.testNights} held-out nights ({summary.testWinters.join(', ')} winters) for one grid cell ({summary.site}), using
          only data available up to each hour after sunset.
        </p>
      </header>

      <section aria-labelledby="caveat" className="rise rounded-[var(--radius-lg)] border-2 border-[var(--risk-watch)] bg-[color-mix(in_srgb,var(--risk-watch)_7%,var(--surface))] p-5 sm:p-6">
        <h2 id="caveat" className="font-bold text-[var(--risk-watch-ink)]">
          Read this first
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>{summary.caveat} ERA5 hourly data stands in for the field probe.</li>
          <li>
            Frost events in the test data: {h.events.map((e) => `${e.nights} night${e.nights === 1 ? '' : 's'} at or below ${e.thresholdC} °C`).join(', ')}. So no
            frost-detection rate can be claimed yet.
          </li>
          <li>Frost thresholds are unverified placeholders.</li>
        </ul>
      </section>

      <section aria-labelledby="headline" className="grid gap-3 sm:grid-cols-3">
        <h2 id="headline" className="sr-only">
          Headline results
        </h2>
        <div className="card rise p-5 sm:p-6">
          <p className="text-sm text-[var(--muted)]">Average error, sunset → {h.last.cutoffH} h later</p>
          <p className="font-[family-name:var(--font-display)] text-4xl font-medium tracking-tight tabular">
            {c(h.first.pala)} → {c(h.last.pala)} °C
          </p>
          <p className="text-sm text-[var(--muted)]">{h.first.n} nights</p>
        </div>
        <div className="card rise p-5 sm:p-6">
          <p className="text-sm text-[var(--muted)]">Lower error than a forecast issued a day earlier</p>
          <p className="font-[family-name:var(--font-display)] text-4xl font-medium tracking-tight tabular">
            {h.first.skillPct}% → {h.last.skillPct}%
          </p>
          <p className="text-sm text-[var(--muted)]">paired on the same {h.first.n} nights</p>
        </div>
        <div className="card rise p-5 sm:p-6">
          <p className="text-sm text-[var(--muted)]">Inside the uncertainty band</p>
          <p className="font-[family-name:var(--font-display)] text-4xl font-medium tracking-tight tabular">{h.pooledCoverage.pct}%</p>
          <p className="text-sm text-[var(--muted)]">
            {h.pooledCoverage.covered} of {h.pooledCoverage.n} night-and-hour checks; at most {h.maxColderPct}% colder than the band
          </p>
        </div>
      </section>

      <section aria-labelledby="by-hour" className="card rise p-5 sm:p-6">
        <h2 id="by-hour" className="font-bold">
          Average error by hours after sunset
        </h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          {h.aheadOfStitchedFromH !== undefined
            ? `Against a much fresher, stitched forecast, Pala only pulls ahead after about ${h.aheadOfStitchedFromH} hours of its own readings.`
            : 'Pala does not pull ahead of the fresher stitched forecast in this backtest.'}
        </p>
        <LazyEvidenceChart rows={rows} />
        <p className="mt-3 text-xs text-[var(--muted)] sm:hidden" aria-hidden>
          Swipe the table sideways to see every column →
        </p>
        <div className="mt-2 -mx-5 overflow-x-auto px-5 sm:mx-0 sm:mt-3 sm:px-0">
          <table className="w-full min-w-[34rem] text-right text-sm tabular [&_td]:whitespace-nowrap [&_td]:pl-3">
            <caption className="sr-only">Mean absolute error in °C and band coverage by hours after sunset, with night counts</caption>
            <thead className="text-[var(--muted)]">
              <tr>
                <th scope="col" className="py-1 text-left font-semibold">
                  Hours after sunset
                </th>
                <th scope="col" className="font-semibold">
                  Pala
                </th>
                <th scope="col" className="font-semibold">
                  Day-earlier forecast
                </th>
                <th scope="col" className="font-semibold">
                  Skill
                </th>
                <th scope="col" className="font-semibold">
                  Stitched forecast
                </th>
                <th scope="col" className="font-semibold">
                  In band
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.cutoffH} className="border-t border-[var(--line)]">
                  <th scope="row" className="py-1 text-left font-normal">
                    {r.cutoffH} h
                  </th>
                  <td>{c(r.pala)} °C</td>
                  <td>{c(r.dayAhead)} °C</td>
                  <td style={{ color: r.skillPct > 0 ? 'var(--risk-green-ink)' : 'var(--risk-danger-ink)' }}>
                    {r.skillPct > 0 ? '+' : ''}
                    {r.skillPct}% <span className="text-[var(--muted)]">(n={r.n})</span>
                  </td>
                  <td>
                    {r.stitched !== undefined ? `${c(r.stitched)} °C` : '–'}{' '}
                    {r.stitchedSkillPct !== undefined && (
                      <span style={{ color: r.stitchedSkillPct > 0 ? 'var(--risk-green-ink)' : 'var(--risk-danger-ink)' }}>
                        ({r.stitchedSkillPct > 0 ? '+' : ''}
                        {r.stitchedSkillPct}%)
                      </span>
                    )}
                  </td>
                  <td>{r.coverage ? `${r.coverage.covered}/${r.coverage.n} (${r.coverage.pct}%)` : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <p className="text-sm text-[var(--muted)]">
        Truth: {summary.truth}. Generated {summary.generatedAt.slice(0, 10)} from revision <code>{summary.gitRevision}</code>, models{' '}
        <code>{summary.modelsVersion}</code>. Every performance sentence Pala uses is listed in <code>docs/CLAIMS.md</code> with its source.
      </p>
    </article>
  );
}
