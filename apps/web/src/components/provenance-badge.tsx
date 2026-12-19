'use client';

import type { ApiStatus } from '@/lib/api';

const STYLE: Record<ApiStatus['badge'], { color: string; label: string; title: string }> = {
  'LIVE SENSOR': { color: 'var(--badge-live)', label: 'LIVE SENSOR', title: 'Readings come from the field probe' },
  SIMULATED: { color: 'var(--badge-sim)', label: 'SIMULATED', title: 'Readings come from the simulator, not a real field' },
  REPLAY: { color: 'var(--badge-replay)', label: 'REPLAY', title: 'A historic night replayed from ERA5 reanalysis, not a live field' },
};

/** Always visible: tells the viewer where the numbers come from. Never hidden or dismissible. */
export function ProvenanceBadge({ status, unreachable }: { status: ApiStatus | undefined; unreachable: boolean }) {
  if (!status) {
    return (
      <span className="inline-flex min-h-8 items-center rounded-full border border-[var(--line)] px-3 text-xs font-bold tracking-wider text-[var(--muted)]">
        {unreachable ? 'OFFLINE' : 'CONNECTING'}
      </span>
    );
  }
  const s = STYLE[status.badge];
  return (
    <span
      role="status"
      title={s.title}
      aria-label={`Data source: ${s.label}. ${s.title}`}
      className="inline-flex min-h-8 items-center gap-2 rounded-full border-2 px-3 text-xs font-bold tracking-wider"
      style={{ borderColor: s.color, color: s.color }}
    >
      <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: s.color }} />
      {s.label}
    </span>
  );
}
