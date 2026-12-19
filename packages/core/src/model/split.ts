/**
 * The frozen time split. Everything that is fitted (baseline drops, regression coefficients,
 * blend weights, band quantiles) uses TRAIN winters only; TEST winters are touched only by the
 * backtest. Changing this split after seeing test results is not allowed.
 */
export const TRAIN_WINTERS: readonly string[] = Object.freeze([
  '2015-2016',
  '2016-2017',
  '2017-2018',
  '2018-2019',
  '2019-2020',
  '2020-2021',
  '2021-2022',
]);

export const TEST_WINTERS: readonly string[] = Object.freeze(['2022-2023', '2023-2024', '2024-2025']);

export type Split = 'train' | 'test';

export function splitOf(winter: string): Split {
  if (TRAIN_WINTERS.includes(winter)) return 'train';
  if (TEST_WINTERS.includes(winter)) return 'test';
  throw new Error(`Winter ${winter} is in neither split`);
}

/** Throws if any row is from a test winter; call this at the top of every fitting routine. */
export function assertTrainOnly(rows: readonly { winter: string }[], context: string): void {
  const leaked = rows.find((r) => splitOf(r.winter) !== 'train');
  if (leaked) throw new Error(`Leakage guard: ${context} received test-winter data (${leaked.winter})`);
}
