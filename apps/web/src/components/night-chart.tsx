'use client';

import { Area, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ApiStatus } from '@/lib/api';
import type { ChartModel } from '@/lib/chart-model';
import { istClock } from '@/lib/time';
import { useLang } from './lang';

const SENSOR_LABEL: Record<ApiStatus['badge'], { en: string; hi: string }> = {
  'LIVE SENSOR': { en: 'Field probe', hi: 'खेत का सेंसर' },
  SIMULATED: { en: 'Simulated probe', hi: 'सिम्युलेटेड सेंसर' },
  REPLAY: { en: 'Replayed night (ERA5)', hi: 'पुरानी रात का रीप्ले (ERA5)' },
};

const LABELS = {
  forecast: { en: 'Forecast', hi: 'पूर्वानुमान' },
  predicted: { en: 'Predicted minimum', hi: 'अनुमानित न्यूनतम' },
  band: { en: 'Likely range', hi: 'संभावित दायरा' },
  watch: { en: 'Watch', hi: 'सतर्क' },
  danger: { en: 'Danger', hi: 'खतरा' },
  sunset: { en: 'Sunset', hi: 'सूर्यास्त' },
  sunrise: { en: 'Sunrise', hi: 'सूर्योदय' },
  now: { en: 'Now', hi: 'अभी' },
  excluded: { en: 'sensor faults hidden from the line', hi: 'सेंसर गड़बड़ी वाली रीडिंग हटाई गईं' },
};

function LegendItem({ color, dashed, area, label }: { color: string; dashed?: boolean; area?: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2">
      <svg aria-hidden width="26" height="12">
        {area ? (
          <rect x="1" y="1" width="24" height="10" rx="2" fill={color} fillOpacity={0.25} stroke={color} strokeOpacity={0.5} />
        ) : (
          <line x1="1" x2="25" y1="6" y2="6" stroke={color} strokeWidth="3" strokeDasharray={dashed ? '5 4' : undefined} />
        )}
      </svg>
      {label}
    </li>
  );
}

/** The night's curve: readings, forecast, the predicted minimum with its band, thresholds, sun. */
export function NightChart({ model, badge }: { model: ChartModel; badge: ApiStatus['badge'] }) {
  const { lang, tr } = useLang();
  const L = (k: keyof typeof LABELS) => LABELS[k][lang];
  const { markers, thresholds } = model;
  // In-chart labels are supplementary (the chart has a text summary); Devanagari gets 14 px.
  const labelSize = lang === 'hi' ? 14 : 11;

  return (
    <figure className="card rise rise-2 p-4 sm:p-5">
      <figcaption className="sr-only">{model.summary}</figcaption>
      <div className="h-72 w-full sm:h-96" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart accessibilityLayer={false} margin={{ top: 22, right: 12, bottom: 4, left: -12 }}>
            <XAxis
              dataKey="t"
              type="number"
              domain={model.domain}
              ticks={model.ticks}
              tickFormatter={(t: number) => istClock(t)}
              stroke="var(--muted)"
              tick={{ fill: 'var(--muted)', fontSize: 12 }}
              allowDuplicatedCategory={false}
            />
            <YAxis
              domain={model.yDomain}
              ticks={model.yTicks}
              allowDecimals={false}
              tickFormatter={(v: number) => `${v}°`}
              stroke="var(--muted)"
              tick={{ fill: 'var(--muted)', fontSize: 12 }}
              width={44}
            />
            {model.yDomain[0] < 0 && <ReferenceLine y={0} stroke="var(--muted)" strokeOpacity={0.6} />}
            <ReferenceLine y={thresholds.watchC} stroke="var(--risk-watch)" strokeDasharray="2 4" label={{ value: `${L('watch')} ${thresholds.watchC}°`, fill: 'var(--risk-watch-ink)', fontSize: labelSize, position: 'insideBottomLeft' }} />
            <ReferenceLine y={thresholds.dangerC} stroke="var(--risk-danger)" strokeDasharray="2 4" label={{ value: `${L('danger')} ${thresholds.dangerC}°`, fill: 'var(--risk-danger-ink)', fontSize: labelSize, position: 'insideTopLeft' }} />
            {markers.sunsetT !== undefined && (
              <ReferenceLine x={markers.sunsetT} stroke="var(--line)" label={{ value: L('sunset'), fill: 'var(--muted)', fontSize: labelSize, position: 'top' }} />
            )}
            {markers.sunriseT !== undefined && (
              <ReferenceLine x={markers.sunriseT} stroke="var(--line)" label={{ value: L('sunrise'), fill: 'var(--muted)', fontSize: labelSize, position: 'top' }} />
            )}
            {markers.nowT !== undefined && (
              <ReferenceLine x={markers.nowT} stroke="var(--accent)" strokeDasharray="3 3" label={{ value: L('now'), fill: 'var(--accent)', fontSize: labelSize, position: 'top' }} />
            )}
            <Area data={model.band} dataKey="band" type="linear" stroke="none" fill="var(--predicted)" fillOpacity={0.28} isAnimationActive={false} />
            <Line data={model.forecast} dataKey="tempC" type="monotone" stroke="var(--forecast)" strokeWidth={2} strokeDasharray="1 5" strokeLinecap="round" dot={false} isAnimationActive={false} name={L('forecast')} />
            <Line data={model.sensor} dataKey="tempC" type="monotone" stroke="var(--sensor)" strokeWidth={2.5} dot={false} isAnimationActive={false} name={SENSOR_LABEL[badge][lang]} />
            <Line data={model.predicted} dataKey="tempC" type="linear" stroke="var(--predicted)" strokeWidth={2.5} strokeDasharray="7 5" dot={{ r: 0 }} isAnimationActive={false} name={L('predicted')} />
            <Tooltip
              contentStyle={{ background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: 8, color: 'var(--ink)' }}
              labelFormatter={(t) => istClock(Number(t))}
              formatter={(v) => (Array.isArray(v) ? `${Number(v[0]).toFixed(1)}–${Number(v[1]).toFixed(1)} °C` : `${Number(v).toFixed(1)} °C`)}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-[var(--muted)]" lang={lang}>
        <LegendItem color="var(--sensor)" label={SENSOR_LABEL[badge][lang]} />
        <LegendItem color="var(--forecast)" dashed label={L('forecast')} />
        <LegendItem color="var(--predicted)" dashed label={L('predicted')} />
        <LegendItem color="var(--predicted)" area label={L('band')} />
      </ul>
      {model.sensor.length === 0 && markers.sunsetT !== undefined && (
        <p className="mt-1 text-sm text-[var(--muted)]" lang={lang}>
          {tr('chart.afterSunset')} ({istClock(markers.sunsetT)})
        </p>
      )}
      {model.excludedCount > 0 && (
        <p className="mt-1 text-sm text-[var(--muted)]" lang={lang}>
          {model.excludedCount} {L('excluded')}
        </p>
      )}
    </figure>
  );
}
