import { execFileSync } from 'node:child_process';

/** Short commit hash plus a dirty marker, so generated evidence names the exact code it came from. */
export function gitRevision(): string {
  try {
    const hash = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
    const dirty = execFileSync('git', ['status', '--porcelain', '--', 'packages', 'services', 'scripts', 'models'], { encoding: 'utf8' }).trim();
    return dirty ? `${hash}-dirty` : hash;
  } catch {
    return 'unknown';
  }
}
