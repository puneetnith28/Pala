/**
 * Data quality report for the downloaded ERA5 winters. Exits non-zero on any critical problem.
 *   npm run data:check -- --site farrukhabad
 */
import { readFileSync, readdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { checkHourlySeries, parseHourlyCsv } from '@pala/core';

const { values } = parseArgs({ options: { site: { type: 'string', default: 'farrukhabad' } } });
const dir = `data/raw/${values.site}`;
const files = readdirSync(dir).filter((f) => f.endsWith('.csv')).sort();
let critical = 0;
let warnings = 0;

for (const file of files) {
  // Each file is one continuous winter; gaps between winters are expected and not checked.
  const report = checkHourlySeries(parseHourlyCsv(readFileSync(`${dir}/${file}`, 'utf8')));
  critical += report.critical;
  warnings += report.warnings;
  process.stdout.write(`${report.critical ? 'FAIL' : 'OK  '}  ${file}: ${report.hours} hours, ${report.critical} critical, ${report.warnings} warnings\n`);
  for (const issue of report.issues.slice(0, 10)) {
    process.stdout.write(`        ${issue.severity} ${issue.kind} at ${issue.ts}: ${issue.detail}\n`);
  }
}

process.stdout.write(`\n${files.length} files, ${critical} critical, ${warnings} warnings\n`);
process.exitCode = critical > 0 ? 1 : 0;
