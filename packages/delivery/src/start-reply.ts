import type { DataMode, Logger } from '@pala/core';
import { TelegramError, type TelegramClient } from './telegram';

/**
 * The bot's answer to /start: a short Hindi + English note on what Pala is, and whether the
 * alerts come from simulated or replayed data or from a real sensor. Nothing is stored: the
 * reply goes to the chat that asked, and the chat id is never kept or logged.
 */

const INTRO_HI = 'नमस्ते! यह पाला है: आलू के खेत के लिए पाले की चेतावनी। रात में पाला पड़ने का खतरा होने पर यहाँ हिंदी में संदेश और आवाज़ वाली चेतावनी आएगी, ICAR-CRIDA और IMD की सलाह के साथ।';
const INTRO_EN = 'Hello! This is Pala, a frost alert for potato fields. When frost is likely tonight, a Hindi text and voice alert arrives here, based on ICAR-CRIDA and IMD advice.';

const SOURCE: Record<DataMode, { hi: string; en: string }> = {
  simulated: {
    hi: 'अभी की चेतावनियाँ नकली (सिम्युलेटेड) डेटा से बनी हैं, खेत के असली सेंसर से नहीं।',
    en: 'Right now the alerts come from simulated data, not a real field sensor.',
  },
  replay: {
    hi: 'अभी की चेतावनियाँ किसी पुरानी रात के मौसम डेटा को दोबारा चलाकर बनी हैं, खेत के असली सेंसर से नहीं।',
    en: "Right now the alerts come from a replayed past night's weather data, not a real field sensor.",
  },
  live: {
    hi: 'चेतावनियाँ खेत में लगे असली सेंसर से बनती हैं।',
    en: 'The alerts come from a real sensor in the field.',
  },
};

export function startReplyText(dataMode: DataMode): string {
  return [`${INTRO_HI}\n${SOURCE[dataMode].hi}`, `${INTRO_EN}\n${SOURCE[dataMode].en}`].join('\n\n');
}

/** "/start", "/start@SomeBot" or "/start <parameter>". */
export function isStartCommand(text: string | undefined): boolean {
  return text !== undefined && /^\/start(@\w+)?(\s|$)/.test(text);
}

/** A /start older than this was sent while the server was off; answering it late would confuse. */
const MAX_START_AGE_SEC = 600;

/**
 * One poll: answers each private chat that sent /start recently, once, and returns the offset
 * that acknowledges every update seen (so none is answered twice). A failed reply is counted,
 * never thrown, so one bad chat cannot stall the loop.
 */
export async function answerStartMessages(
  tg: Pick<TelegramClient, 'getUpdates' | 'sendText'>,
  opts: { dataMode: DataMode; offset?: number; timeoutSec: number; now?: () => number },
): Promise<{ nextOffset?: number; replied: number; failed: number }> {
  const updates = await tg.getUpdates(opts.offset, opts.timeoutSec);
  const nowSec = Math.floor((opts.now ?? Date.now)() / 1000);
  const chats = new Set<string>();
  for (const u of updates) {
    const m = u.message;
    if (!m || m.chat.type !== 'private' || !isStartCommand(m.text)) continue;
    if (m.date !== undefined && nowSec - m.date > MAX_START_AGE_SEC) continue;
    chats.add(String(m.chat.id));
  }
  let replied = 0;
  let failed = 0;
  for (const chatId of chats) {
    try {
      await tg.sendText(chatId, startReplyText(opts.dataMode));
      replied++;
    } catch {
      failed++;
    }
  }
  const lastId = updates.reduce((max, u) => Math.max(max, u.update_id), Number.NEGATIVE_INFINITY);
  return { nextOffset: Number.isFinite(lastId) ? lastId + 1 : opts.offset, replied, failed };
}

const POLL_SEC = 25;
const RETRY_DELAY_MS = 5_000;

/**
 * Long-polls for /start in the background (local server with live delivery). Transient errors
 * back off and retry; a permanent one (bad token, a webhook or another poller active) stops the
 * responder with one warning. It never throws into its caller.
 */
export function createStartResponder(opts: {
  client: Pick<TelegramClient, 'getUpdates' | 'sendText'>;
  dataMode: DataMode;
  log: Pick<Logger, 'info' | 'warn'>;
  pollSec?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}) {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let running = false;
  let offset: number | undefined;
  let loop: Promise<void> = Promise.resolve();

  async function run(): Promise<void> {
    while (running) {
      try {
        const res = await answerStartMessages(opts.client, { dataMode: opts.dataMode, offset, timeoutSec: opts.pollSec ?? POLL_SEC, now: opts.now });
        offset = res.nextOffset;
        if (res.replied || res.failed) opts.log.info('answered /start', { replied: res.replied, failed: res.failed });
      } catch (err) {
        const permanent = err instanceof TelegramError && !err.retryable && !err.timedOut;
        const error = err instanceof Error ? err.message : String(err);
        if (permanent) {
          opts.log.warn('/start replies stopped', { error });
          running = false;
          return;
        }
        opts.log.warn('/start poll failed; retrying', { error });
        await sleep(RETRY_DELAY_MS);
      }
    }
  }

  return {
    start(): void {
      if (running) return;
      running = true;
      loop = run();
    },
    /** Ends the loop after the current poll; does not wait for an open long poll. */
    stop(): void {
      running = false;
    },
    /** Resolves when the loop has ended (for tests and orderly shutdown). */
    done: (): Promise<void> => loop,
  };
}
