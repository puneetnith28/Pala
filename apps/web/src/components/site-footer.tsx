import { DATA_ATTRIBUTION } from '@pala/core/attribution';

/** Data licence attribution (Open-Meteo CC BY 4.0, ERA5) on every page. */
export function SiteFooter() {
  return (
    <footer lang="en" className="mx-auto mt-16 max-w-[90rem] overflow-hidden px-4 pt-8 text-sm text-[var(--muted)] sm:px-6">
      <div className="grid gap-4 border-t border-[var(--line)] pt-6 sm:grid-cols-[1fr_auto] sm:items-start">
        <div className="grid gap-2">
          <p>
            {DATA_ATTRIBUTION.short}{' '}
            <a className="underline underline-offset-4 transition-colors hover:text-[var(--accent)]" href={DATA_ATTRIBUTION.openMeteoUrl} rel="noreferrer" target="_blank">
              open-meteo.com
            </a>{' '}
            ·{' '}
            <a className="underline underline-offset-4 transition-colors hover:text-[var(--accent)]" href={DATA_ATTRIBUTION.licenceUrl} rel="noreferrer" target="_blank">
              CC BY 4.0
            </a>
          </p>
          <p>
            <a className="font-semibold text-[var(--ink)] underline underline-offset-4 transition-colors hover:text-[var(--accent)]" href="/">
              About Pala: how it works, what is real and what is simulated
            </a>
          </p>
          <p className="max-w-[70ch]">
            Pala is a hackathon prototype. Frost thresholds are unverified placeholders; follow your Krishi Vigyan Kendra&apos;s advice.
          </p>
        </div>
        <div aria-hidden className="flex gap-2 sm:pt-1">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--frost)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--risk-green-ink)]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--badge-replay)]" />
        </div>
      </div>
      <p aria-hidden lang="hi" className="serif-hi -mb-[0.32em] mt-6 select-none text-center text-[clamp(6rem,22vw,18rem)] leading-[1.15] text-[var(--surface-2)]">
        पाला
      </p>
    </footer>
  );
}
