'use client';

import dynamic from 'next/dynamic';
import type { EvidenceRow } from '@/lib/evidence';

// The chart code loads only when the evidence page is opened, keeping other pages light.
const EvidenceChart = dynamic(() => import('./evidence-chart'), {
  ssr: false,
  loading: () => <div className="skeleton h-72 w-full" aria-hidden />,
});

export function LazyEvidenceChart({ rows }: { rows: EvidenceRow[] }) {
  return <EvidenceChart rows={rows} />;
}
