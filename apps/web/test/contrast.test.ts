import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** WCAG 2.2 contrast checks for the design tokens in globals.css (AA: 4.5:1 for body text). */
const css = readFileSync(new URL('../src/app/globals.css', import.meta.url), 'utf8');
const token = (name: string): string => {
  const m = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`token --${name} not found`);
  return m[1]!;
};

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lin = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map(lin) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
};
/** color-mix(in srgb, fill p%, base) as used by the hero card background. */
const mix = (fill: string, base: string, p: number) =>
  `#${rgb(fill)
    .map((c, i) => Math.round(c * p + rgb(base)[i]! * (1 - p)))
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')}`;

const AA = 4.5;

describe('design token contrast (WCAG AA)', () => {
  const surfaces = ['bg', 'surface', 'surface-2'];
  it.each(['ink', 'muted', 'accent', 'forecast', 'predicted', 'badge-live', 'badge-sim', 'badge-replay'])('%s text is readable on every surface', (fg) => {
    for (const s of surfaces) expect(contrast(token(fg), token(s)), `${fg} on ${s}`).toBeGreaterThanOrEqual(AA);
  });

  it.each(['green', 'watch', 'danger', 'unknown'])('risk %s ink is readable on surfaces and on its tinted hero card', (risk) => {
    const ink = token(`risk-${risk}-ink`);
    const tinted = mix(token(`risk-${risk}`), token('surface'), 0.14);
    for (const s of surfaces) expect(contrast(ink, token(s)), `${risk} on ${s}`).toBeGreaterThanOrEqual(AA);
    expect(contrast(ink, tinted), `${risk} on tinted card`).toBeGreaterThanOrEqual(AA);
    expect(contrast(token('ink'), tinted), `ink on ${risk} card`).toBeGreaterThanOrEqual(AA);
    expect(contrast(token('muted'), tinted), `muted on ${risk} card`).toBeGreaterThanOrEqual(AA);
  });

  it('text on the accent button is readable', () => {
    expect(contrast(token('accent-ink'), token('accent'))).toBeGreaterThanOrEqual(AA);
  });

  it('computes the reference ratio correctly', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
  });
});
