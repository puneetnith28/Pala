'use client';

import { useStatus, useTonight } from '@/lib/hooks';
import { ageLabel, istClock, minutesBetween } from '@/lib/time';
import { useLang } from './lang';

export function TonightView() {
  const { lang, tr } = useLang();
  const status = useStatus();
  const { readings } = useTonight(status.data);
  const latest = readings.data?.at(-1);

  return (
    <section aria-labelledby="latest-heading" className="card p-4">
      <h1 id="latest-heading" className="text-sm font-semibold text-[var(--muted)]" lang={lang}>
        {tr('age.lastReading')}
      </h1>
      {latest ? (
        <p className="mt-1 text-4xl font-bold tabular">
          {latest.tempC.toFixed(1)} °C{' '}
          <span className="text-base font-normal text-[var(--muted)]">
            {istClock(latest.ts)} · {ageLabel(minutesBetween(latest.receivedAt, Date.now()), lang)}
          </span>
        </p>
      ) : (
        <p className="mt-1" lang={lang}>
          {tr('state.waiting')}
        </p>
      )}
    </section>
  );
}
