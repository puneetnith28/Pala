'use client';

import dynamic from 'next/dynamic';

// The chart library is the heaviest part of the page; the hero card paints before it loads.
export const LazyNightChart = dynamic(() => import('./night-chart').then((m) => m.NightChart), {
  ssr: false,
  loading: () => <ChartSkeleton />,
});

/** Same footprint as the chart, so nothing jumps when it arrives. */
export function ChartSkeleton() {
  return (
    <div className="card p-3 sm:p-4" aria-hidden>
      <div className="skeleton h-72 w-full sm:h-96" />
      <div className="mt-2 h-6" />
    </div>
  );
}
