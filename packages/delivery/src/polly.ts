import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { PollyClient, SynthesizeSpeechCommand } from '@aws-sdk/client-polly';

/**
 * Hindi speech synthesis with Amazon Polly.
 * - Primary: Kajal, neural engine, LanguageCode hi-IN (neural voices are listed for regions such
 *   as us-east-1, hence the separate POLLY_REGION).
 * - Fallback: Aditi, standard engine, with LanguageCode hi-IN forced (Aditi is bilingual and
 *   would otherwise speak Indian English).
 * - Without AWS credentials: a clearly flagged placeholder clip, so the pipeline still runs and
 *   nothing is passed off as real Polly output.
 */

export interface SpeechResult {
  audio: Uint8Array;
  mime: 'audio/mpeg';
  voice: 'Kajal' | 'Aditi' | 'placeholder';
  engine: 'neural' | 'standard' | 'none';
  placeholder: boolean;
}

export interface SpeechSynthesizer {
  synthesize(text: string): Promise<SpeechResult>;
}

/** Polly accepts up to 3,000 billed characters per request; alerts are kept far shorter. */
export const MAX_SPEECH_CHARS = 1500;

type PollyLike = Pick<PollyClient, 'send'>;

async function synth(client: PollyLike, text: string, voice: 'Kajal' | 'Aditi', engine: 'neural' | 'standard'): Promise<Uint8Array> {
  const out = await client.send(new SynthesizeSpeechCommand({ Text: text, OutputFormat: 'mp3', SampleRate: '24000', VoiceId: voice, Engine: engine, LanguageCode: 'hi-IN' }));
  if (!out.AudioStream) throw new Error('Polly returned no audio');
  return out.AudioStream.transformToByteArray();
}

export function createPollySynthesizer(opts: { region: string; client?: PollyLike }): SpeechSynthesizer {
  const client = opts.client ?? new PollyClient({ region: opts.region });
  return {
    async synthesize(text) {
      const input = text.slice(0, MAX_SPEECH_CHARS);
      try {
        return { audio: await synth(client, input, 'Kajal', 'neural'), mime: 'audio/mpeg', voice: 'Kajal', engine: 'neural', placeholder: false };
      } catch (neuralErr) {
        try {
          return { audio: await synth(client, input, 'Aditi', 'standard'), mime: 'audio/mpeg', voice: 'Aditi', engine: 'standard', placeholder: false };
        } catch (standardErr) {
          const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
          throw new Error(`Polly synthesis failed (Kajal neural: ${msg(neuralErr)}; Aditi standard: ${msg(standardErr)})`);
        }
      }
    },
  };
}

const PLACEHOLDER_PATH = new URL('../assets/placeholder-alert.mp3', import.meta.url);

/** Short generated tone, used only when Polly is not configured; always flagged as a placeholder. */
export function createPlaceholderSynthesizer(path: string | URL = PLACEHOLDER_PATH): SpeechSynthesizer {
  const audio = new Uint8Array(readFileSync(path));
  return { synthesize: async () => ({ audio, mime: 'audio/mpeg', voice: 'placeholder', engine: 'none', placeholder: true }) };
}

/**
 * Whether AWS credentials look configured, without reading their values. The credentials file is
 * looked for where the AWS SDK looks: AWS_SHARED_CREDENTIALS_FILE, else ~/.aws/credentials. A
 * wrong "yes" is costly: each Polly call then waits for the SDK's credential lookup to give up.
 */
export function awsCredentialsAvailable(env: Record<string, string | undefined> = process.env): boolean {
  const credentialsFile = env.AWS_SHARED_CREDENTIALS_FILE || join(homedir(), '.aws', 'credentials');
  return Boolean((env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY) || env.AWS_PROFILE || env.AWS_WEB_IDENTITY_TOKEN_FILE || existsSync(credentialsFile));
}

/** `placeholderPath` overrides where the placeholder tone is read from (the Lambda bundle ships its own copy). */
export function createSpeechSynthesizer(opts: { region: string; env?: Record<string, string | undefined>; placeholderPath?: string }): SpeechSynthesizer {
  return awsCredentialsAvailable(opts.env) ? createPollySynthesizer({ region: opts.region }) : createPlaceholderSynthesizer(opts.placeholderPath);
}
