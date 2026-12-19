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
    <div role={tone === 'danger' ? 'alert' : 'status'} className="flex flex-wrap items-center gap-3 rounded-[var(--radius)] border-2 bg-[var(--surface)] px-4 py-3" style={{ borderColor: color }}>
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
      className="ml-auto min-h-11 rounded-[var(--radius)] bg-[var(--accent)] px-4 font-semibold text-[var(--accent-ink)] disabled:opacity-60"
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
    <section className="card grid gap-2 p-5" aria-live="polite">
      <h1 className="text-2xl font-bold" lang={lang}>
        {tr('state.waiting')}
      </h1>
      <p lang={lang} className="text-[var(--muted)]">
        {tr('state.waitingHint')}
      </p>
      {offerDemo ? (
        <p lang={lang}>
          <Link href="/demo" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
            {tr('state.waitingDemo')}
          </Link>
        </p>
      ) : null}
    </section>
  );
}

export function UnreachablePanel() {
  const { lang, tr } = useLang();
  return (
    <section role="alert" className="card grid gap-3 p-5">
      <h1 className="text-2xl font-bold" lang={lang}>
        {tr('state.apiDown')}
      </h1>
      <div className="flex">
        <RetryButton />
      </div>
    </section>
  );
}
