/**
 * Humidity utilities. Dew point is the strongest single predictor of how low a clear, calm night
 * can go (FAO frost protection material).
 */

/** Magnus coefficients (Sonntag 1990 set) over water, valid roughly -45 to 60 C. */
const MAGNUS_A = 17.62;
const MAGNUS_B = 243.12;
/** RH is clamped to this floor so the logarithm stays finite. */
const MIN_RH_PCT = 1;

const clampRh = (rhPct: number): number => Math.min(100, Math.max(MIN_RH_PCT, rhPct));

/** Dew point (C) from air temperature (C) and relative humidity (%), Magnus form. */
export function dewPoint(tempC: number, rhPct: number): number {
  if (!Number.isFinite(tempC) || !Number.isFinite(rhPct)) throw new RangeError('dewPoint needs finite inputs');
  const gamma = Math.log(clampRh(rhPct) / 100) + (MAGNUS_A * tempC) / (MAGNUS_B + tempC);
  // Rounding can push the result a hair above air temperature at 100% RH; it can never exceed it.
  return Math.min(tempC, (MAGNUS_B * gamma) / (MAGNUS_A - gamma));
}

/** Wet-bulb temperature (C), Stull (2011) empirical fit, valid for RH 5-99% and -20 to 50 C. */
export function wetBulb(tempC: number, rhPct: number): number {
  const rh = clampRh(rhPct);
  return (
    tempC * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) +
    Math.atan(tempC + rh) -
    Math.atan(rh - 1.676331) +
    0.00391838 * rh ** 1.5 * Math.atan(0.023101 * rh) -
    4.686035
  );
}

/**
 * Dew point for the model: from the probe's own humidity when available, otherwise the forecast
 * dew point. Returns undefined when neither exists.
 */
export function resolveDewPoint(sensor: { tempC: number; rhPct?: number } | undefined, forecastDewC: number | undefined): { dewC: number; source: 'sensor' | 'forecast' } | undefined {
  if (sensor && sensor.rhPct !== undefined) return { dewC: dewPoint(sensor.tempC, sensor.rhPct), source: 'sensor' };
  if (forecastDewC !== undefined) return { dewC: forecastDewC, source: 'forecast' };
  return undefined;
}
