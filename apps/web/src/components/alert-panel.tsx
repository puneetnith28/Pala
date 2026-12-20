'use client';

import { type Alert, audioUrl } from '@/lib/api';
import { type TelegramTone, telegramStatus } from '@/lib/telegram-status';
import { istClock } from '@/lib/time';
import { voiceSource } from '@/lib/voice-source';
import { useLang } from './lang';

const TONE: Record<TelegramTone, { color: string; mark: string }> = {
  ok: { color: 'var(--risk-green-ink)', mark: '✓' },
  warn: { color: 'var(--risk-watch-ink)', mark: '!' },
  bad: { color: 'var(--risk-danger-ink)', mark: '✕' },
  'dry-run': { color: 'var(--badge-replay)', mark: '○' },
  muted: { color: 'var(--muted)', mark: '…' },
};

const CHANNEL: Record<string, { label: string; color: string }> = {
  sent: { label: 'sent', color: 'var(--risk-green-ink)' },
  'dry-run': { label: 'dry run', color: 'var(--badge-replay)' },
  failed: { label: 'failed', color: 'var(--risk-danger-ink)' },
  skipped: { label: 'skipped', color: 'var(--muted)' },
};

const KIND: Record<string, string> = {
  alert: 'Alert',
  escalation: 'Escalation',
  update: 'Update',
  'de-escalation': 'Easing',
  'all-clear': 'All clear',
};

function Chip({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex min-h-7 items-center gap-1 rounded-full border px-3 text-xs font-semibold" style={{ borderColor: color, color, background: `color-mix(in srgb, ${color} 10%, transparent)` }}>
      {children}
    </span>
  );
}

/** The night's latest message: text in both languages, the voice note and its delivery status. */
export function AlertPanel({ alert, history }: { alert: Alert | undefined; history: readonly Alert[] }) {
  const { lang, tr } = useLang();
  if (!alert) return null;
  const status = telegramStatus(alert);
  const d = TONE[status.tone];

  return (
    <section aria-labelledby="alert-heading" className="card rise rise-3 grid gap-4 p-5 sm:p-6" lang="en">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="alert-heading" className="mr-auto text-xl font-semibold">
          {KIND[alert.kind ?? 'alert'] ?? 'Alert'} · {istClock(alert.ts)}
        </h2>
        <Chip color={d.color}>
          <span aria-hidden>{d.mark}</span> {status.label}
        </Chip>
      </div>

      <div className="rounded-[var(--radius)] border-l-[3px] border-[var(--accent)] bg-[var(--surface-2)]/60 px-4 py-3">
        <p lang="hi" className="text-lg font-semibold text-[var(--accent)]">
          {alert.headlineHi}
        </p>
        <p lang="hi" className="mt-1 whitespace-pre-line">
          {alert.bodyHi}
        </p>
        <details className="mt-2">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm text-[var(--accent)]">English</summary>
          <p lang="en" className="font-semibold">
            {alert.headlineEn}
          </p>
          <p lang="en" className="mt-1 whitespace-pre-line text-sm">
            {alert.bodyEn}
          </p>
        </details>
      </div>

      {alert.audioRef && (
        <div className="grid gap-2 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface-2)] p-4">
          <p className="text-sm font-semibold" lang={lang}>
            {tr('voice.play')}
          </p>
          {/* No autoplay: browsers require a click, and so should a farmer's phone. */}
          <audio controls preload="none" src={audioUrl(alert.audioRef)} className="w-full" aria-label="Voice alert in Hindi" />
          {voiceSource(alert)?.kind === 'polly' && (
            <p className="text-sm text-[var(--muted)]" lang={lang}>
              {tr('voice.polly')} ({alert.voice})
            </p>
          )}
          {voiceSource(alert)?.kind === 'placeholder' && (
            <p className="text-sm" style={{ color: 'var(--risk-watch-ink)' }}>
              Placeholder tone: speech synthesis was not configured when this alert was made. The transcript below is what would be spoken.
            </p>
          )}
          {alert.transcriptHi && (
            <p lang="hi" className="text-sm text-[var(--muted)]">
              {alert.transcriptHi}
            </p>
          )}
        </div>
      )}

      {alert.channels && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-[var(--muted)]">
          Telegram:
          {(['text', 'voice'] as const).map((ch) => {
            const s = CHANNEL[alert.channels![ch]] ?? { label: alert.channels![ch], color: 'var(--muted)' };
            return (
              <Chip key={ch} color={s.color}>
                {ch} {s.label}
              </Chip>
            );
          })}
          {alert.attempts !== undefined && alert.attempts > 1 && <span>after {alert.attempts} attempts</span>}
        </p>
      )}

      {history.length > 1 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm text-[var(--accent)]">Earlier messages tonight ({history.length - 1})</summary>
          <ol className="grid gap-1 text-sm">
            {history.slice(1).map((a) => {
              const st = telegramStatus(a);
              return (
                <li key={a.ts} className="flex flex-wrap gap-x-2 border-t border-[var(--line)] py-1">
                  <span className="tabular">{istClock(a.ts)}</span>
                  <span>{KIND[a.kind ?? 'alert'] ?? 'Alert'}</span>
                  <span className="text-[var(--muted)]">{a.severity}</span>
                  <span style={{ color: TONE[st.tone].color }}>{st.label}</span>
                </li>
              );
            })}
          </ol>
        </details>
      )}
    </section>
  );
}
