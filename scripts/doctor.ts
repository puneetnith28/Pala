/**
 * Environment doctor: reports which prerequisites and optional credentials are present.
 * It never prints secret values, only whether they are set.
 * Usage: npm run doctor
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { looksLikeBotToken } from '../packages/delivery/src/telegram';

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

function env(name: string): string {
  return (process.env[name] ?? '').trim();
}

function isSet(name: string): boolean {
  return env(name).length > 0;
}

/** Shape only: the token itself is never printed. */
function telegramTokenCheck(): Check {
  const name = 'TELEGRAM_BOT_TOKEN (optional delivery)';
  if (!isSet('TELEGRAM_BOT_TOKEN')) return { name, ok: false, detail: 'not set; see docs/TELEGRAM.md', required: false };
  const shaped = looksLikeBotToken(env('TELEGRAM_BOT_TOKEN'));
  return { name, ok: shaped, detail: shaped ? 'set' : 'set but not shaped like a @BotFather token', required: false };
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
  telegramTokenCheck(),
  {
    name: 'TELEGRAM_CHAT_ID (optional delivery)',
    ok: /^-?\d{1,20}$/.test(env('TELEGRAM_CHAT_ID')),
    detail: !isSet('TELEGRAM_CHAT_ID') ? 'not set; run npm run telegram:chat-id after messaging the bot' : /^-?\d{1,20}$/.test(env('TELEGRAM_CHAT_ID')) ? 'set' : 'set but not a numeric chat id',
    required: false,
  },
  {
    name: 'DELIVERY_MODE',
    ok: env('DELIVERY_MODE') !== 'live' || (isSet('TELEGRAM_BOT_TOKEN') && isSet('TELEGRAM_CHAT_ID')),
    detail:
      env('DELIVERY_MODE') !== 'live'
        ? 'dry-run: messages are recorded, not sent'
        : isSet('TELEGRAM_BOT_TOKEN') && isSet('TELEGRAM_CHAT_ID')
          ? 'live: messages are really sent'
          : 'live, but TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are both needed (the API will refuse to start)',
    required: false,
  },
];

for (const c of checks) {
  const mark = c.ok ? 'OK  ' : c.required ? 'FAIL' : 'WARN';
  process.stdout.write(`${mark}  ${c.name}: ${c.detail}\n`);
}

const failed = checks.filter((c) => c.required && !c.ok);
process.exitCode = failed.length > 0 ? 1 : 0;
