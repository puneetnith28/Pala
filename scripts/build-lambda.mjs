// Bundles the Lambda entry point into a single CommonJS file for SAM and Lambda, and copies the
// files the product reads at run time next to it (the Lambda paths are in services/api/src/lambda.ts).
// Usage: npm run build:lambda   (output: services/api/dist/)
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { build } from 'esbuild';

const OUT = 'services/api/dist';

rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/assets`, { recursive: true });

await build({
  entryPoints: ['services/api/src/lambda.ts'],
  outfile: `${OUT}/lambda.cjs`,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  sourcemap: true,
  minify: false,
  legalComments: 'none',
  logLevel: 'info',
  // esbuild leaves import.meta empty in CommonJS; module-level `new URL(x, import.meta.url)` would
  // throw at load. Point it at the bundle; the Lambda passes explicit asset paths anyway.
  banner: { js: 'const __pala_import_meta_url = require("node:url").pathToFileURL(__filename).href;' },
  define: { 'import.meta.url': '__pala_import_meta_url' },
});

// Only what the deployed product reads: no replays (demo controls need the in-memory store).
cpSync('data/sites.json', `${OUT}/data/sites.json`);
for (const model of ['b0.json', 'm1.json', 'm3.json']) cpSync(`models/${model}`, `${OUT}/models/${model}`);
cpSync('packages/agent/data/advisories.json', `${OUT}/assets/advisories.json`);
cpSync('packages/delivery/assets/placeholder-alert.mp3', `${OUT}/assets/placeholder-alert.mp3`);
