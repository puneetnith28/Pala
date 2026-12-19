/**
 * Minimal structured logger: one JSON object per line, greppable by component, deviceId and ts.
 * Fields whose names look secret are redacted so tokens, keys and chat ids never reach logs.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const SECRET_FIELD = /(key|token|secret|password|authorization|chatid)/i;
export const REDACTED = '[redacted]';

export type LogFields = Record<string, unknown>;
export type LogSink = (line: string) => void;

export interface Logger {
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
  child(fields: LogFields): Logger;
}

export interface LoggerOptions {
  component: string;
  level?: LogLevel;
  sink?: LogSink;
  now?: () => Date;
  base?: LogFields;
}

function redact(fields: LogFields): LogFields {
  return Object.fromEntries(
    Object.entries(fields).map(([k, v]) => {
      if (SECRET_FIELD.test(k)) return [k, REDACTED];
      if (v instanceof Error) return [k, { name: v.name, message: v.message }];
      return [k, v];
    }),
  );
}

const defaultSink: LogSink = (line) => {
  process.stderr.write(`${line}\n`);
};

export function createLogger(opts: LoggerOptions): Logger {
  const threshold = LEVEL_ORDER[opts.level ?? 'info'];
  const sink = opts.sink ?? defaultSink;
  const now = opts.now ?? (() => new Date());
  const base = opts.base ?? {};

  const write = (level: LogLevel, msg: string, fields: LogFields = {}): void => {
    if (LEVEL_ORDER[level] < threshold) return;
    const entry = { ts: now().toISOString(), level, component: opts.component, msg, ...redact({ ...base, ...fields }) };
    sink(JSON.stringify(entry));
  };

  return {
    debug: (msg, fields) => write('debug', msg, fields),
    info: (msg, fields) => write('info', msg, fields),
    warn: (msg, fields) => write('warn', msg, fields),
    error: (msg, fields) => write('error', msg, fields),
    child: (fields) => createLogger({ ...opts, base: { ...base, ...fields } }),
  };
}
