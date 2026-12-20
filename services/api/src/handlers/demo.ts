import { z } from 'zod';
import { secretMatches } from '@pala/core';
import type { DemoBudget } from '@pala/delivery';
import { errorResult, json, parseJsonBody } from '../http/responses';
import type { Handler } from '../http/types';
import { DEMO_SPEEDS, DEMO_UNTIL, type DemoController, DemoError } from '../services/demo';

/**
 * Demo routes. GET /demo is public and read-only (what can be played and the current progress);
 * the /admin/demo/* routes change state and require the admin key.
 */

/** How alerts reach Telegram right now: never the token or chat id, only the mode and demo budget. */
export interface TelegramDeliveryInfo {
  deliveryMode: 'live' | 'dry-run' | 'off';
  /** Only with live delivery on simulated or replayed data (demo-safe mode). */
  demoBudget?: DemoBudget;
}

export function createGetDemoHandler(demo: DemoController | undefined, disabledReason: string | undefined, telegram: () => TelegramDeliveryInfo = () => ({ deliveryMode: 'off' })): Handler {
  return async () =>
    json(200, {
      enabled: Boolean(demo?.enabled) && !disabledReason,
      disabledReason,
      speeds: DEMO_SPEEDS,
      sources: demo && !disabledReason ? demo.sources() : [],
      state: demo?.state() ?? { status: 'idle', sent: 0, total: 0 },
      telegram: telegram(),
    });
}

const StartBody = z
  .object({
    source: z.string().min(1).max(64),
    speed: z.union([z.literal(60), z.literal(600), z.literal('max')]).default(60),
    until: z.enum(DEMO_UNTIL).optional(),
  })
  .strict();

type AdminAction = 'start' | 'stop' | 'reset';

export function createDemoAdminHandler(deps: { adminApiKey?: string; demo: DemoController | undefined; disabledReason?: string }, action: AdminAction): Handler {
  return async (event) => {
    if (!secretMatches(deps.adminApiKey, event.headers['x-admin-key'])) return errorResult(401, 'unauthorized');
    const demo = deps.demo;
    if (!demo || deps.disabledReason) return errorResult(409, deps.disabledReason ?? 'demo controls are not available');
    try {
      if (action === 'stop') {
        await demo.stop();
        return json(200, { state: demo.state() });
      }
      if (action === 'reset') return json(200, { state: await demo.reset() });
      const body = parseJsonBody(event);
      if (!body.ok) return body.result;
      const parsed = StartBody.safeParse(body.value);
      if (!parsed.success) return errorResult(400, z.flattenError(parsed.error));
      return json(202, { state: demo.start(parsed.data.source, parsed.data.speed, parsed.data.until) });
    } catch (err) {
      if (err instanceof DemoError) return errorResult(err.statusCode, err.message);
      throw err;
    }
  };
}
