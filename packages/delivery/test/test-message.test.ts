import { describe, expect, it } from 'vitest';
import { createDryRunSender, type Sender } from '../src/deliver';
import { sendTestMessage, sendTestVoice, testMessageText, testVoiceCaption } from '../src/test-message';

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
    const live: Sender = { mode: 'live', sendText: async (t) => void sent.push(t), sendVoice: async () => ({ method: 'voice-mp3' as const }) };
    await expect(sendTestMessage(live, AT)).resolves.toMatchObject({ mode: 'live' });
    expect(sent).toEqual([testMessageText(AT)]);
  });

  it('lets a delivery error reach the caller', async () => {
    const failing: Sender = { mode: 'live', sendText: async () => { throw new Error('telegram sendMessage failed (403): Forbidden'); }, sendVoice: async () => ({ method: 'voice-mp3' as const }) };
    await expect(sendTestMessage(failing, AT)).rejects.toThrow(/403/);
  });

  it('labels the test voice note as a test in its caption', () => {
    expect(testVoiceCaption(AT)).toMatch(/परीक्षण/);
    expect(testVoiceCaption(AT)).toMatch(/test voice note.*not a frost alert/i);
    expect(testVoiceCaption(AT).length).toBeLessThanOrEqual(1024);
  });

  it('sends the voice note through the sender and reports the method Telegram accepted', async () => {
    const got: { bytes: number; caption: string }[] = [];
    const live: Sender = { mode: 'live', sendText: async () => undefined, sendVoice: async (mp3, caption) => { got.push({ bytes: mp3.byteLength, caption }); return { method: 'audio-mp3' as const }; } };
    await expect(sendTestVoice(live, new Uint8Array(10), AT)).resolves.toBe('audio-mp3');
    expect(got).toEqual([{ bytes: 10, caption: testVoiceCaption(AT) }]);
  });

  it('records the voice note in a dry run', async () => {
    const sender = createDryRunSender();
    await expect(sendTestVoice(sender, new Uint8Array(3), AT)).resolves.toBe('dry-run');
    expect(sender.records).toEqual([{ channel: 'voice', text: testVoiceCaption(AT), bytes: 3 }]);
  });
});
