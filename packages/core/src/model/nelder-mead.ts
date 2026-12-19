/**
 * Nelder-Mead simplex minimisation (standard coefficients), small and dependency-free.
 * Bounds are enforced by the caller's objective (for example by clamping parameters).
 */
export interface NelderMeadOptions {
  maxIterations?: number;
  tolerance?: number;
  /** Initial simplex step per parameter. */
  step?: readonly number[];
}

export function nelderMead(f: (x: readonly number[]) => number, x0: readonly number[], opts: NelderMeadOptions = {}): { x: number[]; fx: number; iterations: number } {
  const n = x0.length;
  const maxIt = opts.maxIterations ?? 400;
  const tol = opts.tolerance ?? 1e-8;
  const step = opts.step ?? x0.map((v) => (v === 0 ? 0.5 : Math.abs(v) * 0.1));
  let simplex = [x0.slice(), ...x0.map((_, i) => x0.map((v, j) => (i === j ? v + step[j]! : v)))].map((x) => ({ x, fx: f(x) }));

  let it = 0;
  for (; it < maxIt; it++) {
    simplex = simplex.sort((a, b) => a.fx - b.fx);
    const best = simplex[0]!;
    const worst = simplex[n]!;
    if (Math.abs(worst.fx - best.fx) <= tol * (Math.abs(best.fx) + tol)) break;

    const centroid = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) centroid[j]! += simplex[i]!.x[j]! / n;
    const along = (coef: number) => centroid.map((c, j) => c + coef * (worst.x[j]! - c));

    const reflected = along(-1);
    const fr = f(reflected);
    if (fr < best.fx) {
      const expanded = along(-2);
      const fe = f(expanded);
      simplex[n] = fe < fr ? { x: expanded, fx: fe } : { x: reflected, fx: fr };
    } else if (fr < simplex[n - 1]!.fx) {
      simplex[n] = { x: reflected, fx: fr };
    } else {
      const contracted = along(fr < worst.fx ? -0.5 : 0.5);
      const fc = f(contracted);
      if (fc < Math.min(fr, worst.fx)) {
        simplex[n] = { x: contracted, fx: fc };
      } else {
        simplex = simplex.map((p, i) => (i === 0 ? p : { x: p.x.map((v, j) => best.x[j]! + 0.5 * (v - best.x[j]!)), fx: 0 })).map((p, i) => (i === 0 ? p : { x: p.x, fx: f(p.x) }));
      }
    }
  }
  const bestFinal = simplex.sort((a, b) => a.fx - b.fx)[0]!;
  return { x: bestFinal.x, fx: bestFinal.fx, iterations: it };
}
