// Bundles the Lambda entry point into a single CommonJS file for SAM and Lambda.
// Usage: npm run build:lambda   (output: services/api/dist/lambda.cjs)
import { build } from 'esbuild';

await build({
  entryPoints: ['services/api/src/lambda.ts'],
  outfile: 'services/api/dist/lambda.cjs',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  sourcemap: true,
  minify: false,
  legalComments: 'none',
  logLevel: 'info',
});
