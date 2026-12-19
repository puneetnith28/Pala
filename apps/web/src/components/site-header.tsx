'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ApiError } from '@/lib/api';
import type { CopyKey } from '@/lib/copy';
import { useStatus } from '@/lib/hooks';
import { LangToggle, useLang } from './lang';
import { ProvenanceBadge } from './provenance-badge';

const NAV: { href: string; key: CopyKey }[] = [
  { href: '/', key: 'nav.tonight' },
  { href: '/why', key: 'nav.why' },
  { href: '/evidence', key: 'nav.evidence' },
];

export function SiteHeader() {
  const { lang, tr } = useLang();
  const pathname = usePathname();
  const status = useStatus();
  const unreachable = status.error instanceof ApiError && status.error.isUnreachable;

  return (
    <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[var(--bg)]/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
        <Link href="/" className="flex min-h-11 items-center gap-2 font-bold" aria-label="Pala home">
          <svg aria-hidden viewBox="0 0 32 32" className="h-7 w-7">
            <circle cx="16" cy="16" r="15" fill="var(--surface-2)" stroke="var(--accent)" strokeWidth="2" />
            <path d="M16 6v20M7.3 11l17.4 10M7.3 21l17.4-10" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
          <span className="text-lg tracking-wide">Pala</span>
          <span lang="hi" className="text-base text-[var(--muted)]">
            पाला
          </span>
        </Link>
        {status.data?.site && <span className="hidden text-sm text-[var(--muted)] sm:inline">{status.data.site.name}</span>}
        <div className="ml-auto flex items-center gap-2">
          <ProvenanceBadge status={status.data} unreachable={unreachable} />
          <LangToggle />
        </div>
        <nav aria-label="Main" className="flex w-full gap-1 overflow-x-auto sm:w-auto">
          {NAV.map((item) => {
            const current = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={current ? 'page' : undefined}
                lang={lang}
                className={`flex min-h-11 items-center whitespace-nowrap rounded-[var(--radius)] px-3 text-sm font-semibold ${
                  current ? 'bg-[var(--surface-2)] text-[var(--ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {tr(item.key)}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
