import type { Config } from '@pala/core';
import { type DemoSendGuard, createDemoSendGuard } from '@pala/delivery';

/**
 * Demo-safe mode applies to real (live) delivery while the data is simulated or replayed, so
 * repeated demo takes cannot message the phone again and again. A live sensor is never limited:
 * a real farmer's alert must always go out. Dry-run delivery sends nothing, so needs no guard.
 */
export function demoSendGuardFor(config: Pick<Config, 'dataMode' | 'deliveryMode' | 'demoLiveSendsPerHour'>): DemoSendGuard | undefined {
  if (config.dataMode === 'live' || config.deliveryMode !== 'live') return undefined;
  return createDemoSendGuard({ perHour: config.demoLiveSendsPerHour });
}
