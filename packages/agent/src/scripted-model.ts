import {
  type BaseModelConfig,
  type Message,
  Model,
  type ModelStreamEvent,
  type StreamOptions,
} from '@strands-agents/sdk';

/**
 * A deterministic stand-in for an LLM that drives the REAL Strands agent loop: each model turn
 * replays one scripted step (call a tool, or answer with text). Used for offline tests and the
 * keyless CLI demonstration. It is clearly not a language model and is never presented as one.
 */
export type ScriptedTurn = { toolUse: { name: string; input: unknown } } | { text: string };

export class ScriptedModel extends Model<BaseModelConfig> {
  private config: BaseModelConfig;
  private turn = 0;
  /** Tool names offered to the model on each call, for assertions. */
  readonly offeredTools: string[][] = [];

  constructor(private readonly turns: readonly ScriptedTurn[], config: BaseModelConfig = { modelId: 'scripted' }) {
    super();
    this.config = config;
  }

  updateConfig(modelConfig: BaseModelConfig): void {
    this.config = { ...this.config, ...modelConfig };
  }

  getConfig(): BaseModelConfig {
    return this.config;
  }

  async *stream(_messages: Message[], options?: StreamOptions): AsyncIterable<ModelStreamEvent> {
    this.offeredTools.push((options?.toolSpecs ?? []).map((t) => t.name));
    const step = this.turns[Math.min(this.turn, this.turns.length - 1)];
    this.turn += 1;
    yield { type: 'modelMessageStartEvent', role: 'assistant' };
    if (step && 'toolUse' in step) {
      yield { type: 'modelContentBlockStartEvent', start: { type: 'toolUseStart', name: step.toolUse.name, toolUseId: `scripted-${this.turn}` } };
      yield { type: 'modelContentBlockDeltaEvent', delta: { type: 'toolUseInputDelta', input: JSON.stringify(step.toolUse.input) } };
      yield { type: 'modelContentBlockStopEvent' };
      yield { type: 'modelMessageStopEvent', stopReason: 'toolUse' };
      return;
    }
    yield { type: 'modelContentBlockStartEvent' };
    yield { type: 'modelContentBlockDeltaEvent', delta: { type: 'textDelta', text: step?.text ?? '' } };
    yield { type: 'modelContentBlockStopEvent' };
    yield { type: 'modelMessageStopEvent', stopReason: 'endTurn' };
  }
}
