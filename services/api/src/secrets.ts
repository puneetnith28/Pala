/**
 * Secrets for a deployed function come from SSM Parameter Store (SecureString), read once per
 * cold start, so they never pass through the template, its outputs, or the function's environment.
 * Only when PALA_SECRETS_SOURCE=ssm (the template's default); the local server never calls SSM.
 * A variable that is already set (for example by `sam local` parameter overrides) wins over SSM.
 * Values are never logged: callers get only the names that were filled in.
 */
import { GetParametersCommand, SSMClient } from '@aws-sdk/client-ssm';

/** Environment variable → parameter name under the prefix (for example /pala/admin-api-key). */
export const SSM_SECRET_NAMES = {
  DEVICE_API_KEYS: 'device-api-keys',
  ADMIN_API_KEY: 'admin-api-key',
  READ_API_KEY: 'read-api-key',
  TELEGRAM_BOT_TOKEN: 'telegram-bot-token',
  TELEGRAM_CHAT_ID: 'telegram-chat-id',
  GEMINI_API_KEY: 'gemini-api-key',
} as const;

/** Must match the template's SsmParameterPrefix AllowedPattern. */
const PREFIX_PATTERN = /^\/[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)*\/$/;

/** Reads parameters by full name; names that do not exist are simply absent from the result. */
export type ParameterReader = (names: readonly string[]) => Promise<Readonly<Record<string, string>>>;

export interface ResolvedSecrets {
  env: Readonly<Record<string, string | undefined>>;
  /** Variable names filled from SSM (never their values). */
  fromSsm: readonly string[];
  /** Variable names asked of SSM but not found there (missing parameter or wrong prefix). */
  notInSsm: readonly string[];
}

export async function resolveSecrets(env: Readonly<Record<string, string | undefined>>, read: ParameterReader): Promise<ResolvedSecrets> {
  if (env.PALA_SECRETS_SOURCE !== 'ssm') return { env: { ...env }, fromSsm: [], notInSsm: [] };
  const prefix = env.PALA_SSM_PREFIX?.trim() ?? '';
  if (!PREFIX_PATTERN.test(prefix)) throw new Error('PALA_SSM_PREFIX must look like /pala/ (leading and trailing slash)');
  const missing = (Object.keys(SSM_SECRET_NAMES) as (keyof typeof SSM_SECRET_NAMES)[]).filter((k) => !env[k]?.trim());
  if (missing.length === 0) return { env: { ...env }, fromSsm: [], notInSsm: [] };
  const values = await read(missing.map((k) => prefix + SSM_SECRET_NAMES[k]));
  const filled = missing.flatMap((k) => {
    const value = values[prefix + SSM_SECRET_NAMES[k]];
    return value ? [[k, value] as const] : [];
  });
  const fromSsm = filled.map(([k]) => k);
  return { env: { ...env, ...Object.fromEntries(filled) }, fromSsm, notInSsm: missing.filter((k) => !fromSsm.includes(k)) };
}

/** SSM GetParameters with decryption. Errors name the failure, never a value. */
export function createSsmReader(region: string, client: Pick<SSMClient, 'send'> = new SSMClient({ region })): ParameterReader {
  return async (names) => {
    try {
      const out = await client.send(new GetParametersCommand({ Names: [...names], WithDecryption: true }));
      return Object.fromEntries((out.Parameters ?? []).flatMap((p) => (p.Name && p.Value ? [[p.Name, p.Value]] : [])));
    } catch (err) {
      const name = err instanceof Error ? err.name : 'UnknownError';
      throw new Error(`could not read secrets from SSM Parameter Store (${name})`);
    }
  };
}
