import { describe, expect, it } from 'vitest';
import { voiceSource } from '../src/lib/voice-source';
import { alert } from './fixtures';

describe('voice note source label', () => {
  it('names Amazon Polly and the voice when the alert was spoken by Polly', () => {
    expect(voiceSource(alert({ audioRef: 'a1', voice: 'Kajal', placeholderAudio: false }))).toEqual({ kind: 'polly', voice: 'Kajal' });
    expect(voiceSource(alert({ audioRef: 'a1', voice: 'Aditi', placeholderAudio: false }))).toEqual({ kind: 'polly', voice: 'Aditi' });
  });

  it('marks the placeholder tone as such, whatever voice field it carries', () => {
    expect(voiceSource(alert({ audioRef: 'a1', voice: 'placeholder', placeholderAudio: true }))).toEqual({ kind: 'placeholder' });
    expect(voiceSource(alert({ audioRef: 'a1', voice: 'Kajal', placeholderAudio: true }))).toEqual({ kind: 'placeholder' });
  });

  it('claims nothing when the alert does not say how it was spoken', () => {
    expect(voiceSource(alert({ audioRef: 'a1', voice: undefined, placeholderAudio: undefined }))).toEqual({ kind: 'unknown' });
    expect(voiceSource(alert({ audioRef: 'a1', voice: 'SomeOtherVoice', placeholderAudio: false }))).toEqual({ kind: 'unknown' });
  });

  it('has no label when there is no audio', () => {
    expect(voiceSource(alert({ audioRef: undefined, voice: 'Kajal', placeholderAudio: false }))).toBeUndefined();
  });
});
