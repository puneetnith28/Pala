'use client';

import { useEffect, useState } from 'react';
import useSWR, { type SWRConfiguration } from 'swr';
import { type ApiStatus, api } from './api';

/** Poll fast while data is being replayed or simulated (demo takes), slowly for a live probe. */
export const POLL_DEMO_MS = 5_000;
export const POLL_LIVE_MS = 30_000;

const BASE: SWRConfiguration = {
  keepPreviousData: true,
  revalidateOnFocus: true,
  refreshWhenHidden: false,
  dedupingInterval: 2_000,
  errorRetryCount: 3,
};

export function pollInterval(status: ApiStatus | undefined): number {
  return status && status.dataMode !== 'live' ? POLL_DEMO_MS : POLL_LIVE_MS;
}

export function useStatus() {
  return useSWR('status', () => api.status(), { ...BASE, refreshInterval: POLL_DEMO_MS });
}

/** The night's data for one field: readings, prediction and alerts, polled together. */
export function useTonight(status: ApiStatus | undefined) {
  const refreshInterval = pollInterval(status);
  const deviceId = status?.deviceId;
  const readings = useSWR(deviceId ? ['readings', deviceId] : null, () => api.latestReadings(deviceId!), { ...BASE, refreshInterval });
  const prediction = useSWR(status ? 'prediction' : null, () => api.latestPrediction(), { ...BASE, refreshInterval });
  const alerts = useSWR(status ? 'alerts' : null, () => api.alerts(20), { ...BASE, refreshInterval });
  const health = useSWR(deviceId ? ['health', deviceId] : null, () => api.deviceHealth(deviceId!), { ...BASE, refreshInterval });
  return { readings, prediction, alerts, health };
}

/** Forecast for the night window; refreshed rarely (forecasts change hourly at most). */
export function useForecast(window: { from: string; to: string } | undefined) {
  return useSWR(window ? ['forecast', window.from, window.to] : null, () => api.forecast(window!.from, window!.to), {
    ...BASE,
    refreshInterval: 10 * 60_000,
  });
}

export function useAdvisories() {
  return useSWR('advisories', () => api.advisories(), { ...BASE, refreshInterval: 0, revalidateOnFocus: false });
}

export function useTrace(status: ApiStatus | undefined) {
  return useSWR(status ? 'trace' : null, () => api.latestTrace(), { ...BASE, refreshInterval: pollInterval(status) });
}

/** Demo sources and progress; polled every 2 s while a run is in progress. */
export function useDemo() {
  return useSWR('demo', () => api.demo(), {
    ...BASE,
    refreshInterval: (data) => (data?.state.status === 'running' ? 2_000 : 10_000),
  });
}

/** Wall-clock time that re-renders every `intervalMs`, so ages and staleness keep moving even
 * when the polled data has not changed (a silent probe returns the same readings every poll). */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
