'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useSWRConfig } from 'swr';
import type { Banner } from '@/lib/page-state';
import { ageLabel, istClock } from '@/lib/time';
import { useLang } from './lang';

function Shell({ tone, children }: { tone: 'danger' | 'watch'; children: React.ReactNode }) {
  const color = tone === 'danger' ? 'var(--risk-danger)' : 'var(--risk-watch)';
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className="rise flex flex-wrap items-center gap-3 rounded-[var(--radius-lg)] border-2 px-5 py-3.5" style={{ borderColor: color, background: `color-mix(in srgb, ${color} 8%, var(--surface))` }}>
      {children}
    </div>
  );
}

export function RetryButton() {
  const { tr, lang } = useLang();
  const { mutate } = useSWRConfig();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      lang={lang}
      onClick={async () => {
        setBusy(true);
        await mutate(() => true);
        setBusy(false);
      }}
      className="ml-auto min-h-11 rounded-full bg-[var(--accent)] px-5 font-semibold text-[var(--accent-ink)] transition-transform duration-300 hover:-translate-y-0.5 active:scale-95 disabled:opacity-60"
    >
      {busy ? '…' : tr('state.retry')}
    </button>
  );
}

/** Problems with the data, stated plainly, with the age of what is on screen. */
export function StateBanners({ banners }: { banners: readonly Banner[] }) {
  const { lang, tr } = useLang();
  if (banners.length === 0) return null;
  return (
    <div className="grid gap-2">
      {banners.map((b) => {
        switch (b.kind) {
          case 'api-down':
            return (
              <Shell key={b.kind} tone="danger">
                <p lang={lang}>
                  <strong>{tr('state.apiDown')}</strong> {tr('state.lastGood')}
                </p>
                <RetryButton />
              </Shell>
            );
          case 'bad-response':
            return (
              <Shell key={b.kind} tone="danger">
                <p lang={lang}>{tr('state.badResponse')}</p>
                <RetryButton />
              </Shell>
            );
          case 'stale':
            return (
              <Shell key={b.kind} tone="watch">
                <p lang={lang}>
                  <strong>{tr('state.offline')}</strong> · {tr('age.lastReading')} {istClock(b.lastTs)} ({ageLabel(b.minutes, lang)})
                </p>
              </Shell>
            );
          case 'degraded':
            return (
              <Shell key={b.kind} tone="watch">
                <p lang={lang}>
                  <strong>{tr('state.degraded')}</strong>
                  {b.reasons.length > 0 && (
                    <span lang="en" className="text-[var(--muted)]">
                      {' '}
                      ({b.reasons.join('; ')})
                    </span>
                  )}
                </p>
              </Shell>
            );
        }
      })}
    </div>
  );
}

export function HeroSkeleton() {
  return (
    <div aria-hidden className="grid gap-4">
      <div className="skeleton h-[26rem]" />
      <div className="skeleton h-40" />
    </div>
  );
}

/** `offerDemo` adds a way forward for a simulated or replayed source; a live probe gets no demo link. */
export function WaitingPanel({ offerDemo }: { offerDemo: boolean }) {
  const { lang, tr } = useLang();
  return (
    <section className="card rise grid gap-3 p-6 sm:p-8" aria-live="polite">
      <span aria-hidden lang="hi" className="serif-hi text-5xl leading-none text-[var(--frost)]">पाला</span>
      <h1 className="text-3xl font-semibold" lang={lang}>
        {tr('state.waiting')}
      </h1>
      <p lang={lang} className="text-[var(--muted)]">
        {tr('state.waitingHint')}
      </p>
      {offerDemo ? (
        <p lang={lang}>
          <Link href="/demo" className="inline-flex min-h-11 items-center gap-3 rounded-full bg-[var(--accent)] py-1 pl-5 pr-1 font-semibold text-[var(--accent-ink)] transition-transform duration-300 hover:-translate-y-0.5">
            {tr('state.waitingDemo')}
            <span aria-hidden className="grid h-9 w-9 place-items-center rounded-full bg-[var(--accent-ink)] text-[var(--accent)]">→</span>
          </Link>
        </p>
      ) : null}
    </section>
  );
}

export function UnreachablePanel() {
  const { lang, tr } = useLang();
  return (
    <section role="alert" className="card rise grid gap-3 p-6 sm:p-8">
      <h1 className="text-3xl font-semibold" lang={lang}>
        {tr('state.apiDown')}
      </h1>
      <div className="flex">
        <RetryButton />
      </div>
    </section>
  );
}
