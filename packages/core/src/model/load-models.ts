import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { B0ParamsSchema } from './baselines';
import { M1ParamsSchema } from './m1';
import { BandsSchema, BlendParamsSchema } from './m3';
import type { TrainedModels } from './predict';

const M3FileSchema = z.object({
  params: z.object({ shape: z.enum(['exp', 'sqrt']), params: BlendParamsSchema, bands: BandsSchema }),
});

/** Loads and validates models/*.json written by `npm run train`. The version is a content hash. */
export function loadTrainedModels(dir = 'models'): TrainedModels {
  const read = (name: string) => readFileSync(join(dir, name), 'utf8');
  const [b0Text, m1Text, m3Text] = [read('b0.json'), read('m1.json'), read('m3.json')];
  const m3 = M3FileSchema.parse(JSON.parse(m3Text)).params;
  return {
    version: createHash('sha256').update(b0Text + m1Text + m3Text).digest('hex').slice(0, 12),
    b0: B0ParamsSchema.parse(JSON.parse(b0Text).params),
    m1: M1ParamsSchema.parse(JSON.parse(m1Text).params),
    m2Shape: m3.shape,
    blend: m3.params,
    bands: m3.bands,
  };
}
