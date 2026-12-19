import { DATA_ATTRIBUTION } from '@pala/core/attribution';

/** Data licence attribution (Open-Meteo CC BY 4.0, ERA5) on every page. */
export function SiteFooter() {
  return (
    <footer lang="en" className="mx-auto mt-10 max-w-[90rem] border-t border-[var(--line)] px-4 py-6 text-sm text-[var(--muted)]">
      <p>
        {DATA_ATTRIBUTION.short}{' '}
        <a className="underline underline-offset-2 hover:text-[var(--ink)]" href={DATA_ATTRIBUTION.openMeteoUrl} rel="noreferrer" target="_blank">
          open-meteo.com
        </a>{' '}
        ·{' '}
        <a className="underline underline-offset-2 hover:text-[var(--ink)]" href={DATA_ATTRIBUTION.licenceUrl} rel="noreferrer" target="_blank">
          CC BY 4.0
        </a>
      </p>
      <p className="mt-2">
        Pala is a hackathon prototype. Frost thresholds are unverified placeholders; follow your Krishi Vigyan Kendra&apos;s advice.
      </p>
    </footer>
  );
}
