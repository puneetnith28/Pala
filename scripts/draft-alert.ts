/**
 * Drafts an alert for a real replayed night with the Strands agent.
 *   npm run draft-alert -- --provider scripted          (offline, no key: deterministic stand-in model)
 *   GEMINI_API_KEY=... npm run draft-alert -- --provider gemini
 *   npm run draft-alert -- --provider bedrock           (AWS credentials and Bedrock model access)
 * Options: --evening YYYY-MM-DD --hours <after sunset>
 */
import { parseArgs } from 'node:util';
import { loadConfig } from '@pala/core';
import { ScriptedModel, createModel, loadAdvisories, lookupAdvisories, runStrandsDraft } from '../packages/agent/src/index';
import { exampleSnapshot } from './lib/example-snapshot';

const PROMPT_PLACEHOLDER = 'You draft short, accurate frost alerts in Hindi and English using only the numbers and advisories your tools return.';

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { provider: { type: 'string', default: 'scripted' }, evening: { type: 'string', default: '2017-01-11' }, hours: { type: 'string', default: '6' } },
  });
  const config = loadConfig();
  const snapshot = exampleSnapshot(values.evening, Number(values.hours));
  const table = loadAdvisories();
  const provider = values.provider ?? 'scripted';

  let model;
  if (provider === 'scripted') {
    const ids = lookupAdvisories(table, { crop: snapshot.field.crop, region: snapshot.field.advisoryRegion, risk: snapshot.confirmedRisk }).map((a) => a.id);
    model = new ScriptedModel([
      { toolUse: { name: 'get_prediction', input: {} } },
      { toolUse: { name: 'lookup_advisories', input: { risk: snapshot.confirmedRisk } } },
      {
        toolUse: {
          name: 'strands_structured_output',
          input: { severity: snapshot.confirmedRisk, headlineHi: '(scripted)', bodyHi: '(scripted)', headlineEn: '(scripted)', bodyEn: '(scripted)', advisoryIds: ids, askKvk: ids.length === 0 },
        },
      },
    ]);
  } else if (provider === 'gemini' || provider === 'bedrock') {
    model = await createModel({ provider, geminiApiKey: config.geminiApiKey, bedrockRegion: config.awsRegion });
  } else {
    throw new Error('--provider must be scripted, gemini or bedrock');
  }

  const result = await runStrandsDraft({ model, snapshot, table, systemPrompt: PROMPT_PLACEHOLDER });
  process.stdout.write(`${JSON.stringify({ provider, prediction: { predictedMinC: snapshot.prediction.predictedMinC, risk: snapshot.confirmedRisk }, trace: result.trace.map((t) => t.tool), draft: result.draft }, null, 2)}\n`);
}

main().catch((err: unknown) => {
  process.stderr.write(`draft-alert: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
