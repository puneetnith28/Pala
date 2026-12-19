/**
 * Ordinary least squares via the normal equations (X'X) b = X'y, solved by Gaussian elimination
 * with partial pivoting. Small, dependency-free and adequate for a handful of features.
 */

/** Solves A x = b for a square matrix A; throws when A is singular. */
export function solveLinear(a: readonly (readonly number[])[], b: readonly number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r;
    if (Math.abs(m[pivot]![col]!) < 1e-12) throw new Error('singular matrix: features are collinear or constant');
    [m[col], m[pivot]] = [m[pivot]!, m[col]!];
    for (let r = col + 1; r < n; r++) {
      const factor = m[r]![col]! / m[col]![col]!;
      for (let c = col; c <= n; c++) m[r]![c]! -= factor * m[col]![c]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = m[r]![n]!;
    for (let c = r + 1; c < n; c++) sum -= m[r]![c]! * x[c]!;
    x[r] = sum / m[r]![r]!;
  }
  return x;
}

/** Fits y = b0 + b1 x1 + ... ; returns [b0, b1, ...]. */
export function fitOls(rows: readonly (readonly number[])[], y: readonly number[]): number[] {
  if (rows.length !== y.length || rows.length === 0) throw new Error('fitOls needs equally sized, non-empty inputs');
  const k = rows[0]!.length + 1;
  if (rows.length < k) throw new Error(`fitOls needs at least ${k} rows`);
  const xtx = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const xty = new Array<number>(k).fill(0);
  rows.forEach((row, i) => {
    const x = [1, ...row];
    for (let p = 0; p < k; p++) {
      xty[p]! += x[p]! * y[i]!;
      for (let q = 0; q < k; q++) xtx[p]![q]! += x[p]! * x[q]!;
    }
  });
  return solveLinear(xtx, xty);
}

export function predictLinear(beta: readonly number[], x: readonly number[]): number {
  return x.reduce((s, v, i) => s + v * beta[i + 1]!, beta[0]!);
}
