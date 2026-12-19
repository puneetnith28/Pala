'use client';

import type { HeroModel, Risk } from '@/lib/hero';
import { istClock, istClockHi } from '@/lib/time';
import { useLang } from './lang';

const RISK_STYLE: Record<Risk, { fill: string; ink: string }> = {
  GREEN: { fill: 'var(--risk-green)', ink: 'var(--risk-green-ink)' },
  WATCH: { fill: 'var(--risk-watch)', ink: 'var(--risk-watch-ink)' },
  DANGER: { fill: 'var(--risk-danger)', ink: 'var(--risk-danger-ink)' },
  UNKNOWN: { fill: 'var(--risk-unknown)', ink: 'var(--risk-unknown-ink)' },
};

/** Shape differs per level so the risk reads without colour (colour-blind safe). */
export function RiskIcon({ risk, className = 'h-10 w-10' }: { risk: Risk; className?: string }) {
  const c = RISK_STYLE[risk].ink;
  const common = { fill: 'none', stroke: c, strokeWidth: 2.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg aria-hidden viewBox="0 0 40 40" className={className}>
      {risk === 'GREEN' && (
        <>
          <circle cx="20" cy="20" r="16" {...common} />
          <path d="M12.5 20.5l5 5 10-11" {...common} />
        </>
      )}
      {risk === 'WATCH' && (
        <>
          <path d="M20 4L37 34H3z" {...common} />
          <path d="M20 15v9M20 29v.5" {...common} />
        </>
      )}
      {risk === 'DANGER' && (
        <>
          <path d="M20 3v34M5.3 11.5l29.4 17M5.3 28.5l29.4-17" {...common} />
          <path d="M15 5l5 4 5-4M15 35l5-4 5 4" {...common} />
        </>
      )}
      {risk === 'UNKNOWN' && (
        <>
          <circle cx="20" cy="20" r="16" {...common} strokeDasharray="4 4" />
          <path d="M15.5 15.5a4.5 4.5 0 118 2.8c-1.6 1.4-3.5 2.2-3.5 4.7M20 28v.5" {...common} />
        </>
      )}
    </svg>
  );
}

const fmt = (n: number) => `${n.toFixed(1)}°C`;

export function HeroCard({ hero, thresholdsVerified }: { hero: HeroModel; thresholdsVerified: boolean }) {
  const { lang, tr } = useLang();
  const style = RISK_STYLE[hero.risk];
  const riskWord = tr(`risk.${hero.risk}`);

  return (
    <section
      aria-labelledby="hero-heading"
      className="rounded-[var(--radius)] border-2 p-4 sm:p-5"
      style={{ borderColor: style.fill, background: `color-mix(in srgb, ${style.fill} 14%, var(--surface))` }}
    >
      <div className="flex items-center gap-3">
        <RiskIcon risk={hero.risk} />
        <h1 id="hero-heading" className="leading-tight">
          <span className="block text-sm font-semibold text-[var(--muted)]" lang={lang}>
            {tr('hero.title')}
          </span>
          <span className="block text-3xl font-extrabold sm:text-4xl" style={{ color: style.ink }} lang={lang}>
            {riskWord}
          </span>
          {lang === 'hi' && (
            <span className="block text-sm font-semibold tracking-wider text-[var(--muted)]" lang="en">
              {hero.risk}
            </span>
          )}
        </h1>
      </div>

      {hero.provisional && (
        <p className="mt-3 rounded-lg bg-[var(--surface-2)] px-3 py-2 text-sm" lang={lang}>
          {tr('hero.provisional')}
        </p>
      )}
      {hero.rising && (
        <p className="mt-3 rounded-lg bg-[var(--surface-2)] px-3 py-2 text-sm" lang={lang}>
          ↑ {tr('hero.rising')}
        </p>
      )}

      {hero.minC !== null ? (
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
          <div className="col-span-2">
            <dt className="text-sm text-[var(--muted)]" lang={lang}>
              {tr('hero.lowest')}
            </dt>
            <dd className="text-5xl font-extrabold tabular">{fmt(hero.minC)}</dd>
          </div>
          {hero.lowC !== null && hero.highC !== null && (
            <div>
              <dt className="text-sm text-[var(--muted)]" lang={lang}>
                {tr('hero.range')}
              </dt>
              <dd className="text-lg font-semibold tabular">
                {fmt(hero.lowC)} – {fmt(hero.highC)}
              </dd>
            </div>
          )}
          {hero.minAtTs && (
            <div>
              <dt className="text-sm text-[var(--muted)]" lang={lang}>
                {tr('hero.at')}
              </dt>
              <dd className="text-lg font-semibold" lang={lang}>
                {lang === 'hi' ? istClockHi(hero.minAtTs) : istClock(hero.minAtTs)}
              </dd>
            </div>
          )}
          {hero.forecastMinC !== null && (
            <div className="col-span-2">
              <dt className="text-sm text-[var(--muted)]" lang={lang}>
                {tr('hero.forecast')}
              </dt>
              <dd className="text-lg font-semibold tabular" style={{ color: 'var(--forecast)' }}>
                {fmt(hero.forecastMinC)}
              </dd>
            </div>
          )}
        </dl>
      ) : (
        hero.reasons.length > 0 && (
          <div className="mt-4">
            <h2 className="text-sm text-[var(--muted)]" lang={lang}>
              {tr('hero.why')}
            </h2>
            <ul className="mt-1 list-disc pl-5 text-sm" lang="en">
              {hero.reasons.slice(0, 3).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
        )
      )}

      {hero.degraded && (
        <p className="mt-3 text-sm" style={{ color: 'var(--risk-watch-ink)' }} lang={lang}>
          ⚠ {tr('state.degraded')}
        </p>
      )}
      <p className="mt-3 text-xs text-[var(--muted)]" lang={lang}>
        {hero.predictedAtTs && (
          <>
            {tr('hero.updated')} {istClock(hero.predictedAtTs)}
            {!thresholdsVerified && ' · '}
          </>
        )}
        {!thresholdsVerified && tr('hero.unverified')}
      </p>
    </section>
  );
}

export function ActionsCard({ hero }: { hero: HeroModel }) {
  const { lang, tr } = useLang();
  if (hero.risk === 'UNKNOWN') return null;
  return (
    <section aria-labelledby="actions-heading" className="card p-4">
      <h2 id="actions-heading" className="text-lg font-bold" lang={lang}>
        {tr('actions.title')}
      </h2>
      {hero.actions.length === 0 ? (
        <p className="mt-2" lang={lang}>
          {hero.risk === 'GREEN' ? tr('actions.none') : tr('actions.kvk')}
        </p>
      ) : (
        <ol className="mt-2 grid gap-3">
          {hero.actions.map((a, i) => (
            <li key={a.id} className="flex gap-3">
              <span aria-hidden className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--surface-2)] text-sm font-bold">
                {i + 1}
              </span>
              <div>
                <p lang="hi" className="text-[17px]">
                  {a.hi}
                </p>
                <p lang="en" className="text-sm text-[var(--muted)]">
                  {a.en}
                </p>
                {a.source && (
                  <p className="mt-1 text-sm">
                    <span lang={lang}>{tr('actions.source')}: </span>
                    <a href={a.source.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-[var(--accent)] underline underline-offset-2">
                      {a.source.label}
                    </a>
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
