'use client';

import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { EvidenceRow } from '@/lib/evidence';

/** Average error by hours after sunset: Pala against both forecast baselines. */
export default function EvidenceChart({ rows }: { rows: EvidenceRow[] }) {
  return (
    <div className="h-72 w-full" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart accessibilityLayer={false} data={rows} margin={{ top: 8, right: 12, bottom: 18, left: -8 }}>
          <CartesianGrid stroke="var(--line)" strokeDasharray="3 3" />
          <XAxis dataKey="cutoffH" stroke="var(--muted)" tick={{ fill: 'var(--muted)', fontSize: 12 }} label={{ value: 'Hours after sunset', position: 'insideBottom', offset: -10, fill: 'var(--muted)', fontSize: 12 }} />
          <YAxis stroke="var(--muted)" tick={{ fill: 'var(--muted)', fontSize: 12 }} tickFormatter={(v: number) => `${v.toFixed(1)}°`} width={48} />
          <Tooltip contentStyle={{ background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: 8, color: 'var(--ink)' }} formatter={(v) => `${Number(v).toFixed(2)} °C`} labelFormatter={(h) => `${h} h after sunset`} />
          <Legend wrapperStyle={{ fontSize: 13, paddingTop: 8 }} verticalAlign="top" height={28} />
          <Line dataKey="pala" name="Pala" stroke="var(--predicted)" strokeWidth={2.5} dot={false} isAnimationActive={false} />
          <Line dataKey="dayAhead" name="Forecast issued a day earlier" stroke="var(--forecast)" strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
          <Line dataKey="stitched" name="Fresher stitched forecast" stroke="var(--muted)" strokeWidth={2} strokeDasharray="2 4" dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
