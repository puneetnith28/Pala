import type { HourlyWeather } from '../weather/archive';

/**
 * Quality checks for hourly weather series. Critical problems fail the data build; warnings are
 * reported for review. Nothing is silently interpolated or dropped here.
 */

const HOUR_MS = 3_600_000;
/** An hour-to-hour temperature change larger than this is implausible for 2 m air temperature. */
export const MAX_HOURLY_JUMP_C = 8;
/** Dew point may exceed air temperature slightly through rounding; beyond this it is an error. */
export const DEW_TOLERANCE_C = 0.5;
export const MAX_WIND_KMH = 200;

export type Severity = 'critical' | 'warning';
export interface QualityIssue {
  severity: Severity;
  kind: 'gap' | 'duplicate' | 'out-of-range' | 'jump' | 'dew-above-air';
  ts: string;
  detail: string;
}

export interface QualityReport {
  hours: number;
  critical: number;
  warnings: number;
  issues: QualityIssue[];
}

export function checkHourlySeries(rows: readonly HourlyWeather[]): QualityReport {
  const issues: QualityIssue[] = [];
  const sorted = [...rows].sort((a, b) => a.ts.localeCompare(b.ts));

  sorted.forEach((r, i) => {
    if (r.tempC < -40 || r.tempC > 60) issues.push({ severity: 'critical', kind: 'out-of-range', ts: r.ts, detail: `tempC ${r.tempC}` });
    if (r.rhPct < 0 || r.rhPct > 100) issues.push({ severity: 'critical', kind: 'out-of-range', ts: r.ts, detail: `rhPct ${r.rhPct}` });
    if (r.cloudPct < 0 || r.cloudPct > 100) issues.push({ severity: 'critical', kind: 'out-of-range', ts: r.ts, detail: `cloudPct ${r.cloudPct}` });
    if (r.windKmh < 0 || r.windKmh > MAX_WIND_KMH) issues.push({ severity: 'critical', kind: 'out-of-range', ts: r.ts, detail: `windKmh ${r.windKmh}` });
    if (r.dewC > r.tempC + DEW_TOLERANCE_C) issues.push({ severity: 'warning', kind: 'dew-above-air', ts: r.ts, detail: `dew ${r.dewC} > air ${r.tempC}` });

    const prev = sorted[i - 1];
    if (!prev) return;
    const gapMs = Date.parse(r.ts) - Date.parse(prev.ts);
    if (gapMs === 0) issues.push({ severity: 'critical', kind: 'duplicate', ts: r.ts, detail: 'duplicate timestamp' });
    else if (gapMs > HOUR_MS) issues.push({ severity: 'critical', kind: 'gap', ts: prev.ts, detail: `${gapMs / HOUR_MS - 1} missing hour(s) after this` });
    else if (gapMs === HOUR_MS && Math.abs(r.tempC - prev.tempC) > MAX_HOURLY_JUMP_C) {
      issues.push({ severity: 'warning', kind: 'jump', ts: r.ts, detail: `${prev.tempC} -> ${r.tempC} C in one hour` });
    }
  });

  return {
    hours: rows.length,
    critical: issues.filter((x) => x.severity === 'critical').length,
    warnings: issues.filter((x) => x.severity === 'warning').length,
    issues,
  };
}
