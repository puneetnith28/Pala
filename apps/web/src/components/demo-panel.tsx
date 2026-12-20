'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSWRConfig } from 'swr';
import { ApiError, type DemoSpeed, demoAction } from '@/lib/api';
import { useDemo, useStatus } from '@/lib/hooks';
import { istClock, istDateLabel } from '@/lib/time';

const KEY_STORAGE = 'pala.demoKey';
const SPEEDS: { value: DemoSpeed; label: string }[] = [
  { value: 60, label: '60× (1 min = 1 s)' },
  { value: 600, label: '600×' },
  { value: 'max', label: 'Max' },
];

/**
 * Hidden demo controls (not linked from navigation). Every action needs the demo access key,
 * checked by the dashboard server. Press R anywhere outside a text field to reset between takes.
 */
export function DemoPanel() {
  const status = useStatus();
  const demo = useDemo();
  const { mutate } = useSWRConfig();
  const [accessKey, setAccessKey] = useState('');
  const [source, setSource] = useState('');
  const [speed, setSpeed] = useState<DemoSpeed>(60);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setAccessKey(window.sessionStorage.getItem(KEY_STORAGE) ?? '');
  }, []);

  const sources = demo.data?.sources ?? [];
  useEffect(() => {
    if (!source && sources[0]) setSource(sources[0].id);
  }, [source, sources]);

  const run = useCallback(
    async (action: 'start' | 'stop' | 'reset') => {
      if (!accessKey) {
        setMessage({ kind: 'error', text: 'Enter the demo access key first.' });
        return;
      }
      setBusy(true);
      setMessage(null);
      try {
        window.sessionStorage.setItem(KEY_STORAGE, accessKey);
        await demoAction(action, accessKey, action === 'start' ? { source, speed } : undefined);
        // Confirms the action only; the progress line shows the live status.
        const done = { start: 'Started.', stop: 'Stopped.', reset: 'Reset: the store is empty.' };
        setMessage({ kind: 'ok', text: done[action] });
        // Refresh every view at once, so the dashboard matches the new state immediately.
        await mutate(() => true);
      } catch (err) {
        setMessage({ kind: 'error', text: err instanceof ApiError ? err.message : 'Request failed.' });
      } finally {
        setBusy(false);
      }
    },
    [accessKey, source, speed, mutate],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.key.toLowerCase() !== 'r' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) return;
      e.preventDefault();
      if (!busy) void run('reset');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, run]);

  const state = demo.data?.state;
  const running = state?.status === 'running';
  const pct = state && state.total > 0 ? Math.round((state.sent / state.total) * 100) : 0;
  const button = 'min-h-11 rounded-full px-5 font-semibold transition-transform duration-300 hover:-translate-y-0.5 active:scale-95 disabled:opacity-50 disabled:hover:translate-y-0';

  return (
    <div className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-4" lang="en">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Demo controls</h1>
      <p className="text-sm text-[var(--muted)]">
        Data mode: <strong>{status.data?.badge ?? '…'}</strong>. Simulated scenarios and historic replays are always labelled as such on every page. Press{' '}
        <kbd className="rounded border border-[var(--line)] px-1">R</kbd> to reset between takes.
      </p>

      {demo.data && !demo.data.enabled ? (
        <p role="alert" className="card rise p-5 sm:p-6">
          Demo controls are off: {demo.data.disabledReason ?? 'not available'}.
        </p>
      ) : (
        <form
          className="card rise grid grid-cols-[minmax(0,1fr)] gap-5 p-5 sm:p-6"
          onSubmit={(e) => {
            e.preventDefault();
            void run('start');
          }}
        >
          <label className="grid grid-cols-[minmax(0,1fr)] gap-1">
            <span className="text-sm font-semibold">Demo access key</span>
            <input
              type="password"
              autoComplete="off"
              value={accessKey}
              onChange={(e) => setAccessKey(e.target.value)}
              className="min-h-11 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg)] px-3"
            />
          </label>
          <label className="grid grid-cols-[minmax(0,1fr)] gap-1">
            <span className="text-sm font-semibold">{status.data?.dataMode === 'replay' ? 'Historic night (ERA5 replay)' : 'Scenario'}</span>
            <select value={source} onChange={(e) => setSource(e.target.value)} className="min-h-11 w-full min-w-0 truncate rounded-[var(--radius)] border border-[var(--line)] bg-[var(--bg)] px-3" disabled={running}>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id}: {s.label}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="grid gap-1" disabled={running}>
            <legend className="text-sm font-semibold">Speed</legend>
            <div className="flex flex-wrap gap-2">
              {SPEEDS.map((s) => (
                <label key={String(s.value)} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius)] border border-[var(--line)] px-3">
                  <input type="radio" name="speed" checked={speed === s.value} onChange={() => setSpeed(s.value)} />
                  {s.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || running || !source} className={`${button} bg-[var(--accent)] text-[var(--accent-ink)]`}>
              Start
            </button>
            <button type="button" disabled={busy || !running} onClick={() => void run('stop')} className={`${button} border border-[var(--line)]`}>
              Stop
            </button>
            <button type="button" disabled={busy} onClick={() => void run('reset')} className={`${button} border border-[var(--risk-danger)] text-[var(--risk-danger-ink)]`}>
              Reset (R)
            </button>
          </div>
        </form>
      )}

      <section aria-labelledby="progress-heading" className="card rise grid gap-3 p-5 sm:p-6" aria-live="polite">
        <h2 id="progress-heading" className="font-semibold">
          Progress
        </h2>
        {state ? (
          <>
            <p>
              Status: <strong>{state.status}</strong>
              {state.source && ` · ${state.source}`}
              {state.speed && ` · ${state.speed === 'max' ? 'max speed' : `${state.speed}×`}`}
            </p>
            {state.total > 0 && (
              <>
                <div className="h-3 overflow-hidden rounded-full bg-[var(--bg)]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Readings sent">
                  <div className="h-full bg-[var(--accent)] transition-[width]" style={{ width: `${pct}%` }} />
                </div>
                <p className="text-sm text-[var(--muted)] tabular">
                  {state.sent} / {state.total} readings
                  {state.dataFromTs && state.dataToTs && ` · data ${istDateLabel(state.dataFromTs)} ${istClock(state.dataFromTs)} → ${istClock(state.dataToTs)} IST`}
                </p>
              </>
            )}
            {state.error && <p className="text-[var(--risk-danger-ink)]">{state.error}</p>}
          </>
        ) : (
          <p className="text-[var(--muted)]">{demo.error ? 'Cannot reach the Pala server.' : 'Loading…'}</p>
        )}
        {message && (
          <p role={message.kind === 'error' ? 'alert' : 'status'} className={message.kind === 'error' ? 'text-[var(--risk-danger-ink)]' : 'text-[var(--risk-green-ink)]'}>
            {message.text}
          </p>
        )}
      </section>
    </div>
  );
}
