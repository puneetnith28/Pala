'use client';

import { useMemo } from 'react';
import { buildChartModel } from '@/lib/chart-model';
import { alertsForNight, buildHero } from '@/lib/hero';
import { pageState } from '@/lib/page-state';
import { useAdvisories, useForecast, useNow, useStatus, useTonight } from '@/lib/hooks';
import { ageLabel, istClock, minutesBetween } from '@/lib/time';
import { AlertPanel } from './alert-panel';
import { ActionsCard, HeroCard } from './hero-card';
import { useLang } from './lang';
import { HeroSkeleton, StateBanners, UnreachablePanel, WaitingPanel } from './state-banners';
import { ChartSkeleton, LazyNightChart } from './night-chart-lazy';

export function TonightView() {
  const { lang, tr } = useLang();
  const status = useStatus();
  const { readings, prediction, alerts, health } = useTonight(status.data);
  const advisories = useAdvisories();
  const latest = readings.data?.at(-1);
  const p = prediction.data;
  const window = p ? { from: p.inputs.sunsetTs, to: p.inputs.sunriseTs } : undefined;
  const forecast = useForecast(window);

  const hero = useMemo(() => buildHero({ prediction: p, alerts: alerts.data ?? [], advisories: advisories.data ?? [] }), [p, alerts.data, advisories.data]);
  const nightAlerts = useMemo(() => alertsForNight(alerts.data ?? [], p), [alerts.data, p]);
  const model = useMemo(
    () => (status.data ? buildChartModel({ readings: readings.data ?? [], prediction: p, forecast: forecast.data, thresholds: status.data.thresholds }) : undefined),
    [status.data, readings.data, p, forecast.data],
  );

  const now = useNow();
  const state = pageState({
    statusLoaded: status.data !== undefined,
    errors: [status.error, readings.error, prediction.error, alerts.error],
    readings: readings.data,
    prediction: p,
    health: health.data,
    nowMs: now,
  });

  if (state.mode === 'unreachable') return <UnreachablePanel />;
  if (state.mode === 'waiting') return <WaitingPanel offerDemo={status.data !== undefined && status.data.badge !== 'LIVE SENSOR'} />;

  return (
    <div className="grid gap-4">
      <StateBanners banners={state.banners} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
      <div className="grid gap-4">
        {state.mode === 'loading' ? (
          <HeroSkeleton />
        ) : (
          <>
            <HeroCard hero={hero} thresholdsVerified={status.data?.thresholds.verified ?? false} />
            <ActionsCard hero={hero} />
            {/* Phones: the voice alert follows the actions. Desktop: it sits under the chart. */}
            <div className="lg:hidden">
              <AlertPanel alert={nightAlerts[0]} history={nightAlerts} />
            </div>
          </>
        )}
      </div>
      <div className="grid gap-4">
        <section aria-labelledby="latest-heading" className="card flex flex-wrap items-baseline gap-x-3 px-4 py-3">
          <h2 id="latest-heading" className="text-sm font-semibold text-[var(--muted)]" lang={lang}>
            {tr('age.lastReading')}
          </h2>
          {latest ? (
            <p className="text-2xl font-bold tabular">
              {latest.tempC.toFixed(1)} °C{' '}
              <span className="text-sm font-normal text-[var(--muted)]">
                {istClock(latest.ts)} · {ageLabel(minutesBetween(latest.receivedAt, now), lang)}
              </span>
            </p>
          ) : (
            <p lang={lang}>{tr('state.waiting')}</p>
          )}
        </section>
        {model && status.data && state.mode === 'ready' ? <LazyNightChart model={model} badge={status.data.badge} /> : <ChartSkeleton />}
        {state.mode === 'ready' && (
          <div className="hidden lg:block">
            <AlertPanel alert={nightAlerts[0]} history={nightAlerts} />
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
