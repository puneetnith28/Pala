'use client';

import { DATA_ATTRIBUTION } from '@pala/core/attribution';
import type { AdvisoryView, AgentTrace, ApiStatus, Prediction } from '@/lib/api';
import { useAdvisories, useStatus, useTonight, useTrace } from '@/lib/hooks';
import { sectionState } from '@/lib/page-state';
import { istClock } from '@/lib/time';
import { ApiError } from '@/lib/api';
import { StateBanners } from './state-banners';

const MODEL_NAMES: Record<string, string> = {
  M1: 'Regression on evening conditions (M1)',
  M2: 'Cooling-curve fit to tonight’s readings (M2)',
  M3: 'Blend of M1 and M2 (M3, used)',
  B0: 'Persistence baseline (B0)',
  B1: 'Forecast minimum (B1)',
};

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="card rise p-5 sm:p-6">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Estimate({ p }: { p: Prediction }) {
  const d = p.details;
  const primary = d?.estimates.find((e) => e.modelId === p.modelId)?.minC ?? null;
  // The engine never predicts a minimum above what the probe reads now.
  const capped = p.predictedMinC !== null && primary !== null && p.predictedMinC < primary - 0.005;
  return (
    <Section id="estimate" title="How tonight’s estimate was made">
      <p className="text-sm text-[var(--muted)]">
        Run for {istClock(p.predictedAtTs)} IST, {p.inputs.hoursSinceSunset.toFixed(1)} h after sunset, from {p.inputs.readingCount} readings. Model used: {p.modelId}.
        {p.degraded && ' Degraded: some inputs were missing.'}
      </p>
      <ul className="mt-3 list-disc space-y-1 pl-5">
        {p.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {d && (
        <>
          <table className="mt-4 w-full text-sm">
            <caption className="sr-only">Each model’s estimate of tonight’s minimum</caption>
            <thead className="text-left text-[var(--muted)]">
              <tr>
                <th scope="col" className="py-1 font-semibold">
                  Model
                </th>
                <th scope="col" className="text-right font-semibold">
                  Minimum
                </th>
              </tr>
            </thead>
            <tbody>
              {d.estimates.map((e) => (
                <tr key={e.modelId} className="border-t border-[var(--line)]" style={e.modelId === p.modelId ? { color: 'var(--predicted)', fontWeight: 600 } : undefined}>
                  <th scope="row" className="py-1 text-left font-normal">
                    {MODEL_NAMES[e.modelId] ?? e.modelId}
                  </th>
                  <td className="text-right tabular">{e.minC === null ? 'not available' : `${e.minC.toFixed(1)} °C`}</td>
                </tr>
              ))}
              {p.predictedMinC !== null && (
                <tr className="border-t-2 border-[var(--line)] font-semibold">
                  <th scope="row" className="py-1 text-left">
                    Final estimate{capped && ' (capped at the current reading: the minimum cannot be above it)'}
                  </th>
                  <td className="text-right tabular">{p.predictedMinC.toFixed(1)} °C</td>
                </tr>
              )}
            </tbody>
          </table>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-[var(--muted)]">Weight on the cooling curve</dt>
              <dd>
                <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-[var(--bg)]" aria-hidden>
                  <div className="h-full bg-[var(--predicted)]" style={{ width: `${Math.round(d.weightM2 * 100)}%` }} />
                </div>
                <span className="tabular">{Math.round(d.weightM2 * 100)}%</span>
                <span className="text-sm text-[var(--muted)]"> (grows with hours since sunset, as the curve learns tonight)</span>
              </dd>
            </div>
            <div>
              <dt className="text-sm text-[var(--muted)]">Radiation gate</dt>
              <dd>{d.gate}</dd>
            </div>
            <div>
              <dt className="text-sm text-[var(--muted)]">Coldest reading so far</dt>
              <dd className="tabular">{d.observedMinC === null ? '–' : `${d.observedMinC.toFixed(1)} °C`}</dd>
            </div>
            <div>
              <dt className="text-sm text-[var(--muted)]">Risk this run / confirmed</dt>
              <dd>
                {p.risk} / {d.confirmedRisk ?? p.risk}
                <span className="text-sm text-[var(--muted)]"> (a change needs two runs in a row)</span>
              </dd>
            </div>
          </dl>
        </>
      )}
    </Section>
  );
}

function Trace({ trace, loading }: { trace: AgentTrace | null | undefined; loading: boolean }) {
  return (
    <Section id="agent" title="How the alert was written">
      {!trace ? (
        <p className="text-[var(--muted)]" aria-busy={loading}>{loading ? 'Loading\u2026' : 'No alert has been drafted yet tonight.'}</p>
      ) : (
        <>
          <p>
            Drafted by {trace.source === 'llm' ? 'the language model agent' : 'the fixed template (no language model)'} at {istClock(trace.ts)} IST
            {trace.cached && ', reused from cache'}. Risk {trace.confirmedRisk}; cited advisories: {trace.advisoryIds.join(', ') || 'none'}.
          </p>
          {trace.fallbackReasons.length > 0 && (
            <p className="mt-1 text-sm" style={{ color: 'var(--risk-watch-ink)' }}>
              Fell back to the template: {trace.fallbackReasons.join('; ')}
            </p>
          )}
          <details className="mt-2">
            <summary className="flex min-h-11 cursor-pointer items-center text-[var(--accent)]">Agent trace ({trace.tools.length} tool calls)</summary>
            <ol className="grid gap-2 text-sm">
              {trace.tools.map((t, i) => (
                <li key={`${t.tool}-${i}`} className="rounded-lg bg-[var(--bg)] p-2">
                  <p className="font-mono font-semibold">{t.tool}</p>
                  <p className="break-words font-mono text-[var(--muted)]">in: {t.input}</p>
                  <p className="break-words font-mono">out: {t.output}</p>
                </li>
              ))}
            </ol>
          </details>
        </>
      )}
    </Section>
  );
}

function Sources({ status, advisories }: { status: ApiStatus | undefined; advisories: readonly AdvisoryView[] }) {
  return (
    <Section id="sources" title="Where the data comes from">
      <ul className="list-disc space-y-1 pl-5">
        <li>
          Temperature readings: <strong>{status?.badge ?? '…'}</strong>
          {status?.dataMode === 'replay' && ' (ERA5 reanalysis interpolated to minutes; not a field probe)'}
          {status?.dataMode === 'simulated' && ' (scripted scenario; not a real field)'}.
        </li>
        <li>
          Forecast: Open-Meteo. {DATA_ATTRIBUTION.short}
        </li>
        <li>
          Thresholds: watch {status?.thresholds.watchC ?? '–'} °C, danger {status?.thresholds.dangerC ?? '–'} °C ({status?.thresholds.verified ? 'verified' : 'unverified placeholders'}).
        </li>
      </ul>
      <h3 className="mt-3 font-semibold">Advice comes only from these cited advisories</h3>
      <ul className="mt-1 grid gap-2 text-sm">
        {advisories.map((a) => (
          <li key={a.id} className="border-t border-[var(--line)] pt-2">
            <span className="font-mono">{a.id}</span> · {a.region} ·{' '}
            <a href={a.source.url} target="_blank" rel="noreferrer" className="text-[var(--accent)] underline underline-offset-2">
              {a.source.publisher}, {a.source.title} ({a.source.date})
            </a>
            <span className="text-[var(--muted)]">
              {' '}
              · quote {a.verification.quoteMatched ? 'matched in source' : 'not matched'} · {a.verification.humanReviewed ? 'reviewed by a person' : 'awaiting expert review'}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function WhyView() {
  const status = useStatus();
  const { prediction } = useTonight(status.data);
  const trace = useTrace(status.data);
  const advisories = useAdvisories();
  const estimateLoading = sectionState(prediction.data, prediction.error ?? status.error) === 'loading';
  const traceLoading = sectionState(trace.data, trace.error ?? status.error) === 'loading';
  const down = [status.error, prediction.error, trace.error].some((e) => e instanceof ApiError && e.isUnreachable);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4" lang="en">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Why Pala says what it says</h1>
      {down && <StateBanners banners={[{ kind: 'api-down' }]} />}
      {prediction.data ? (
        <Estimate p={prediction.data} />
      ) : (
        <p className="card p-5 text-[var(--muted)] sm:p-6" aria-busy={estimateLoading}>
          {estimateLoading ? 'Loading tonight\u2019s estimate\u2026' : 'No estimate yet tonight.'}
        </p>
      )}
      <Trace trace={trace.data} loading={traceLoading} />
      <Sources status={status.data} advisories={advisories.data ?? []} />
    </div>
  );
}
