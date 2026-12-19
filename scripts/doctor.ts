/**
 * Environment doctor: reports which prerequisites and optional credentials are present.
 * It never prints secret values, only whether they are set.
 * Usage: npm run doctor
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

interface Check {
  name: string;
  ok: boolean;
  detail: string;
  required: boolean;
}

const MIN_NODE_MAJOR = 20;

function commandVersion(cmd: string, args: string[]): string | undefined {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10_000 })
      .split('\n')[0]
      ?.trim();
  } catch {
    return undefined;
  }
}

function isSet(name: string): boolean {
  return (process.env[name] ?? '').trim().length > 0;
}

const nodeMajor = Number(process.versions.node.split('.')[0]);
const dockerUsable = commandVersion('docker', ['info', '--format', '{{.ServerVersion}}']);
const hasAwsCredentials =
  (isSet('AWS_ACCESS_KEY_ID') && isSet('AWS_SECRET_ACCESS_KEY')) ||
  isSet('AWS_PROFILE') ||
  existsSync(join(homedir(), '.aws', 'credentials'));

const checks: Check[] = [
  { name: 'Node.js >= 20', ok: nodeMajor >= MIN_NODE_MAJOR, detail: process.versions.node, required: true },
  { name: 'git', ok: !!commandVersion('git', ['--version']), detail: commandVersion('git', ['--version']) ?? 'missing', required: true },
  { name: 'Docker daemon (DynamoDB Local, SAM)', ok: !!dockerUsable, detail: dockerUsable ?? 'not usable; in-memory fallback applies', required: false },
  { name: 'ffmpeg (audio conversion fallback)', ok: !!commandVersion('ffmpeg', ['-version']), detail: commandVersion('ffmpeg', ['-version']) ? 'present' : 'missing', required: false },
  { name: 'AWS credentials (Polly, deployment)', ok: hasAwsCredentials, detail: hasAwsCredentials ? 'found' : 'not found', required: false },
  { name: 'DEVICE_API_KEYS', ok: isSet('DEVICE_API_KEYS'), detail: isSet('DEVICE_API_KEYS') ? 'set' : 'not set (ingest will reject every device)', required: false },
  { name: 'GEMINI_API_KEY (optional LLM provider)', ok: isSet('GEMINI_API_KEY'), detail: isSet('GEMINI_API_KEY') ? 'set' : 'not set; template provider works without it', required: false },
  { name: 'TELEGRAM_BOT_TOKEN (optional delivery)', ok: isSet('TELEGRAM_BOT_TOKEN'), detail: isSet('TELEGRAM_BOT_TOKEN') ? 'set' : 'not set', required: false },
];

for (const c of checks) {
  const mark = c.ok ? 'OK  ' : c.required ? 'FAIL' : 'WARN';
  process.stdout.write(`${mark}  ${c.name}: ${c.detail}\n`);
}

const failed = checks.filter((c) => c.required && !c.ok);
process.exitCode = failed.length > 0 ? 1 : 0;
