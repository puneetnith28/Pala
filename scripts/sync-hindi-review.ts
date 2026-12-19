/**
 * Regenerates the dashboard-labels table in docs/HINDI_REVIEW.md from apps/web/src/lib/copy.ts,
 * keeping reviewer, date and status columns already filled in for unchanged lines.
 *   npx tsx scripts/sync-hindi-review.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { COPY } from '../apps/web/src/lib/copy';

const PATH = 'docs/HINDI_REVIEW.md';
const HEADING = '## Dashboard labels (`apps/web/src/lib/copy.ts`)';

const doc = readFileSync(PATH, 'utf8');
const start = doc.indexOf(HEADING);
if (start < 0) throw new Error(`missing heading in ${PATH}`);
const end = doc.indexOf('\n## ', start + HEADING.length);
const section = doc.slice(start, end < 0 ? undefined : end);

const previous = new Map<string, string[]>();
for (const line of section.split('\n')) {
  const cells = line.split('|').map((c) => c.trim());
  const key = cells[1]?.match(/^`(.+)`$/)?.[1];
  if (key) previous.set(key, cells);
}

const rows = Object.entries(COPY).map(([key, v]) => {
  const old = previous.get(key);
  const keep = old && old[2] === v.hi ? old.slice(4, 7) : ['', '', 'pending'];
  return `| \`${key}\` | ${v.hi} | ${v.en} | ${keep.join(' | ')} |`;
});
const table = [HEADING, '', '| Key | Hindi | English | Reviewer | Date | Status |', '|---|---|---|---|---|---|', ...rows, ''].join('\n');
writeFileSync(PATH, doc.slice(0, start) + table + (end < 0 ? '' : doc.slice(end)));
console.log(`${rows.length} dashboard labels written to ${PATH}`);
