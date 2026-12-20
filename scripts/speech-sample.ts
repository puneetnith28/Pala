/**
 * Renders the Hindi voice note for a real replayed night, exactly as delivery would speak it, and
 * writes the MP3 to a file so it can be played.
 *   npm run speech:sample                     -> <system temp dir>/pala-speech-sample.mp3
 *   npm run speech:sample -- --out alert.mp3
 * The default moment (2017-01-11, 3 h after sunset) is a WATCH night, so the sample is a warning.
 * With AWS credentials it uses Amazon Polly (Kajal neural in POLLY_REGION, Aditi standard as the
 * fallback). Without them it writes the labelled placeholder tone and says so.
 */
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadConfig } from '@pala/core';
import { loadAdvisories, templateDraft } from '../packages/agent/src/index';
import { createSpeechSynthesizer, speechFor } from '../packages/delivery/src/index';
import { exampleSnapshot } from './lib/example-snapshot';

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      out: { type: 'string', default: join(tmpdir(), 'pala-speech-sample.mp3') },
      evening: { type: 'string', default: '2017-01-11' },
      hours: { type: 'string', default: '3' },
    },
    strict: true,
  });
  const hours = Number(values.hours);
  if (values.hours.trim() === '' || !Number.isFinite(hours) || hours < 0 || hours > 14) throw new Error('--hours must be between 0 and 14');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.evening)) throw new Error('--evening must be YYYY-MM-DD, one of the nights in docs/REPLAYS.md');

  const config = loadConfig();
  const snapshot = exampleSnapshot(values.evening, hours);
  const draft = templateDraft(snapshot, loadAdvisories());
  const transcript = speechFor({ ...draft, sources: [] });
  const clip = await createSpeechSynthesizer({ region: config.pollyRegion }).synthesize(transcript);
  writeFileSync(values.out, clip.audio);

  const lines = [
    `Night: ${values.evening} (REPLAY), ${hours} h after sunset, risk ${snapshot.confirmedRisk}`,
    `Transcript (${transcript.length} characters): ${transcript}`,
    clip.placeholder
      ? 'Voice: PLACEHOLDER tone. No AWS credentials were found, so this is not Polly output.'
      : `Voice: Amazon Polly ${clip.voice} (${clip.engine}) in ${config.pollyRegion}`,
    `Wrote ${clip.audio.byteLength} bytes of MP3 to ${values.out}`,
  ];
  process.stdout.write(`${lines.join('\n')}\n`);
}

main().catch((err: unknown) => {
  process.stderr.write(`speech-sample: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
