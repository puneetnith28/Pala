import { quantile } from './m3';

/**
 * Site microclimate offset: how much colder (negative) or warmer the field's probe runs than the
 * grid forecast at the night minimum, learned over several real nights. A robust median is used,
 * and nothing is applied until enough nights exist. FAO notes cold air drains to low spots, but
 * no typical size of the offset is assumed or quoted.
 */

export const DEFAULT_MIN_OFFSET_NIGHTS = 3;

export interface OffsetNight {
  evening: string;
  observedMinC: number;
  forecastMinC: number;
}

export type OffsetEstimate =
  | { state: 'learning'; offsetC: null; nights: number; needed: number }
  | { state: 'ready'; offsetC: number; nights: number; needed: number }
  | { state: 'assumed'; offsetC: number; nights: 0; needed: number };

export function estimateOffset(nights: readonly OffsetNight[], minNights = DEFAULT_MIN_OFFSET_NIGHTS): OffsetEstimate {
  const unique = [...new Map(nights.map((n) => [n.evening, n])).values()];
  if (unique.length < minNights) return { state: 'learning', offsetC: null, nights: unique.length, needed: minNights };
  const diffs = unique.map((n) => n.observedMinC - n.forecastMinC);
  return { state: 'ready', offsetC: Math.round(quantile(diffs, 0.5) * 100) / 100, nights: unique.length, needed: minNights };
}

/** A demo-only offset that must be shown as "assumed" wherever it appears (PROVENANCE rule 5). */
export function assumedOffset(offsetC: number, minNights = DEFAULT_MIN_OFFSET_NIGHTS): OffsetEstimate {
  return { state: 'assumed', offsetC, nights: 0, needed: minNights };
}

/** UI label that follows the provenance rules. */
export function describeOffset(o: OffsetEstimate): string {
  const signed = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)} C`;
  switch (o.state) {
    case 'learning':
      return `learning your field (${o.nights} of ${o.needed} nights)`;
    case 'ready':
      return `your field vs forecast: ${signed(o.offsetC)} (median of ${o.nights} nights)`;
    case 'assumed':
      return `assumed field offset ${signed(o.offsetC)} (demo value, not measured)`;
  }
}

/** Applies a ready or assumed offset to a forecast minimum; a learning estimate changes nothing. */
export function applyOffset(forecastMinC: number, o: OffsetEstimate): number {
  return o.offsetC === null ? forecastMinC : forecastMinC + o.offsetC;
}
