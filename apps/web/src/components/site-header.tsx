'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ApiError } from '@/lib/api';
import type { CopyKey } from '@/lib/copy';
import { useStatus } from '@/lib/hooks';
import { LangToggle, useLang } from './lang';
import { Logo } from './logo';
import { ProvenanceBadge } from './provenance-badge';

const NAV: { href: string; key: CopyKey }[] = [
  { href: '/tonight', key: 'nav.tonight' },
  { href: '/why', key: 'nav.why' },
  { href: '/evidence', key: 'nav.evidence' },
];

export function SiteHeader() {
  const { lang, tr } = useLang();
  const pathname = usePathname();
  const status = useStatus();
  const unreachable = status.error instanceof ApiError && status.error.isUnreachable;

  return (
    <header className="z-20 border-b sm:sticky sm:top-0 border-[var(--line)]/70 bg-[var(--bg)]/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[90rem] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 sm:px-6">
        {/* The landing page is a static file, not a Next route, so this is a plain link. */}
        <a href="/" aria-label="Pala home" className="group flex min-h-11 items-center gap-2.5">
          <Logo className="h-8 w-8 transition-transform duration-500 group-hover:rotate-[60deg]" />
          <span lang="en" className="flex items-end gap-[3px] font-[family-name:var(--font-display)] text-[1.45rem] font-bold leading-none tracking-tight">
            Pala
            <span aria-hidden className="mb-[4px] h-[7px] w-[7px] rounded-full bg-[var(--accent)]" />
          </span>
          <span lang="hi" className="serif-hi text-lg leading-none text-[var(--frost)]">
            पाला
          </span>
        </a>
        {status.data?.site && (
          <span className="hidden items-center gap-2 rounded-full border border-[var(--line)] px-3 py-1 text-sm text-[var(--muted)] sm:inline-flex">
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[var(--frost)]" />
            {status.data.site.name}
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <ProvenanceBadge status={status.data} unreachable={unreachable} />
          <LangToggle />
        </div>
        <nav aria-label="Main" className="grid w-full grid-cols-3 gap-1 rounded-[1.75rem] border border-[var(--line)] bg-[var(--surface)]/70 p-1 sm:flex sm:w-auto sm:rounded-full">
          {NAV.map((item) => {
            const current = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={current ? 'page' : undefined}
                lang={lang}
                className={`flex min-h-11 items-center justify-center gap-1.5 rounded-full px-2 py-1 text-center text-sm font-semibold leading-tight transition-colors duration-300 sm:gap-2 sm:whitespace-nowrap sm:px-4 ${
                  current ? 'bg-[var(--surface-2)] text-[var(--ink)] shadow-[inset_0_0_0_1px_var(--line)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {current && <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />}
                {tr(item.key)}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
