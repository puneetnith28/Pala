import { describe, expect, it } from 'vitest';
import { createDryRunSender, type Sender } from '../src/deliver';
import { sendTestMessage, testMessageText } from '../src/test-message';

const AT = new Date('2026-12-20T14:05:00Z'); // 19:35 IST

describe('telegram test message', () => {
  it('says plainly that it is a test and not a frost alert, in Hindi and English, with the IST time', () => {
    const text = testMessageText(AT);
    expect(text).toContain('परीक्षण');
    expect(text).toMatch(/test message/i);
    expect(text).toMatch(/not a frost alert/i);
    expect(text).toContain('19:35 IST');
  });

  it('records instead of sending when the sender is a dry run', async () => {
    const sender = createDryRunSender();
    await expect(sendTestMessage(sender, AT)).resolves.toEqual({ mode: 'dry-run', text: testMessageText(AT) });
    expect(sender.records).toEqual([{ channel: 'text', text: testMessageText(AT) }]);
  });

  it('passes the text to a live sender once and reports it as sent', async () => {
    const sent: string[] = [];
    const live: Sender = { mode: 'live', sendText: async (t) => void sent.push(t), sendVoice: async () => 'voice-mp3' };
    await expect(sendTestMessage(live, AT)).resolves.toMatchObject({ mode: 'live' });
    expect(sent).toEqual([testMessageText(AT)]);
  });

  it('lets a delivery error reach the caller', async () => {
    const failing: Sender = { mode: 'live', sendText: async () => { throw new Error('telegram sendMessage failed (403): Forbidden'); }, sendVoice: async () => 'voice-mp3' };
    await expect(sendTestMessage(failing, AT)).rejects.toThrow(/403/);
  });
});
