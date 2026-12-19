'use client';

import { useMemo } from 'react';
import { buildChartModel } from '@/lib/chart-model';
import { useForecast, useStatus, useTonight } from '@/lib/hooks';
import { ageLabel, istClock, minutesBetween } from '@/lib/time';
import { useLang } from './lang';
import { NightChart } from './night-chart';

export function TonightView() {
  const { lang, tr } = useLang();
  const status = useStatus();
  const { readings, prediction } = useTonight(status.data);
  const latest = readings.data?.at(-1);
  const p = prediction.data;
  const window = p ? { from: p.inputs.sunsetTs, to: p.inputs.sunriseTs } : undefined;
  const forecast = useForecast(window);

  const model = useMemo(
    () => (status.data ? buildChartModel({ readings: readings.data ?? [], prediction: p, forecast: forecast.data, thresholds: status.data.thresholds }) : undefined),
    [status.data, readings.data, p, forecast.data],
  );

  return (
    <div className="grid gap-4">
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
      {model && status.data && <NightChart model={model} badge={status.data.badge} />}
    </div>
  );
}
