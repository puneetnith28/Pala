/**
 * Minimal, dependency-free SVG line chart for the evidence pack: readable at video resolution,
 * colour plus distinct dash patterns so series are distinguishable without colour.
 */
export interface Series {
  label: string;
  points: readonly { x: number; y: number | null }[];
  color: string;
  dash?: string;
}

export interface ChartOptions {
  title: string;
  xLabel: string;
  yLabel: string;
  series: readonly Series[];
  yMin?: number;
  yMax?: number;
  /** Optional horizontal reference line, e.g. nominal coverage. */
  reference?: { y: number; label: string };
  width?: number;
  height?: number;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function lineChartSvg(o: ChartOptions): string {
  const width = o.width ?? 960;
  const height = o.height ?? 540;
  const m = { top: 60, right: 220, bottom: 70, left: 80 };
  const plotW = width - m.left - m.right;
  const plotH = height - m.top - m.bottom;
  const xs = o.series.flatMap((s) => s.points.map((p) => p.x));
  const ys = o.series.flatMap((s) => s.points.flatMap((p) => (p.y === null ? [] : [p.y])));
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = o.yMin ?? Math.floor(Math.min(...ys, o.reference?.y ?? Number.POSITIVE_INFINITY) * 2) / 2;
  const yMax = o.yMax ?? Math.ceil(Math.max(...ys, o.reference?.y ?? Number.NEGATIVE_INFINITY) * 2) / 2;
  const sx = (x: number) => m.left + ((x - xMin) / (xMax - xMin || 1)) * plotW;
  const sy = (y: number) => m.top + plotH - ((y - yMin) / (yMax - yMin || 1)) * plotH;

  const yTicks = Array.from({ length: 6 }, (_, i) => yMin + ((yMax - yMin) * i) / 5);
  const xTicks = [...new Set(xs)].sort((a, b) => a - b);
  const grid = [
    ...yTicks.map((y) => `<line x1="${m.left}" x2="${m.left + plotW}" y1="${sy(y)}" y2="${sy(y)}" stroke="#d0d7de" stroke-width="1"/><text x="${m.left - 10}" y="${sy(y) + 5}" text-anchor="end" font-size="16" fill="#24292f">${y.toFixed(1)}</text>`),
    ...xTicks.map((x) => `<text x="${sx(x)}" y="${m.top + plotH + 26}" text-anchor="middle" font-size="16" fill="#24292f">${x}</text>`),
  ];
  const lines = o.series.map((s) => {
    const segs = s.points.filter((p) => p.y !== null).map((p, i) => `${i === 0 ? 'M' : 'L'}${sx(p.x).toFixed(1)},${sy(p.y!).toFixed(1)}`);
    return `<path d="${segs.join(' ')}" fill="none" stroke="${s.color}" stroke-width="3" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}/>`;
  });
  const legend = o.series.map(
    (s, i) => `<line x1="${width - m.right + 20}" x2="${width - m.right + 60}" y1="${m.top + 20 + i * 30}" y2="${m.top + 20 + i * 30}" stroke="${s.color}" stroke-width="3" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}/><text x="${width - m.right + 68}" y="${m.top + 26 + i * 30}" font-size="16" fill="#24292f">${esc(s.label)}</text>`,
  );
  const ref = o.reference
    ? `<line x1="${m.left}" x2="${m.left + plotW}" y1="${sy(o.reference.y)}" y2="${sy(o.reference.y)}" stroke="#57606a" stroke-width="2" stroke-dasharray="2 6"/><text x="${m.left + plotW - 4}" y="${sy(o.reference.y) - 8}" text-anchor="end" font-size="15" fill="#57606a">${esc(o.reference.label)}</text>`
    : '';
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(o.title)}">`,
    `<rect width="${width}" height="${height}" fill="#ffffff"/>`,
    `<text x="${m.left}" y="34" font-size="22" font-weight="600" fill="#24292f">${esc(o.title)}</text>`,
    ...grid,
    ref,
    ...lines,
    ...legend,
    `<text x="${m.left + plotW / 2}" y="${height - 18}" text-anchor="middle" font-size="17" fill="#24292f">${esc(o.xLabel)}</text>`,
    `<text transform="translate(24 ${m.top + plotH / 2}) rotate(-90)" text-anchor="middle" font-size="17" fill="#24292f">${esc(o.yLabel)}</text>`,
    '</svg>',
    '',
  ].join('\n');
}
