import { describe, expect, it } from 'vitest';
import { MAX_SPEECH_CHARS_20S, buildSpeech, hindiClock, hindiDecimal, hindiInteger, speakableHindi } from '../src/speech';

describe('Hindi numbers', () => {
  it('spells irregular numbers correctly', () => {
    expect([0, 5, 11, 19, 29, 39, 40, 45, 49, 59].map(hindiInteger)).toEqual(['शून्य', 'पाँच', 'ग्यारह', 'उन्नीस', 'उनतीस', 'उनतालीस', 'चालीस', 'पैंतालीस', 'उनचास', 'उनसठ']);
    expect(hindiInteger(75)).toBe('75');
  });

  it('reads decimals and negatives', () => {
    expect(hindiDecimal('1.2')).toBe('एक दशमलव दो');
    expect(hindiDecimal('0.5')).toBe('शून्य दशमलव पाँच');
    expect(hindiDecimal('-1.0')).toBe('माइनस एक दशमलव शून्य');
  });

  it('reads clock times', () => {
    expect(hindiClock(5, 40)).toBe('पाँच बजकर चालीस मिनट');
    expect(hindiClock(6, 0)).toBe('छह बजे');
  });
});

describe('speakableHindi (tricky phrases)', () => {
  const cases: [string, string][] = [
    ['तापमान लगभग 1.2°C', 'तापमान लगभग एक दशमलव दो डिग्री'],
    ['सुबह 5:40 के आसपास', 'सुबह पाँच बजकर चालीस मिनट के आसपास'],
    ['3-4 जगह धुआँ करें', 'तीन से चार जगह धुआँ करें'],
    ['दायरा -0.8 से 1.7°C', 'दायरा माइनस शून्य दशमलव आठ से एक दशमलव सात डिग्री'],
    ['क्या करें: 1. हल्की सिंचाई करें', 'क्या करें। हल्की सिंचाई करें'],
    ['कृषि विज्ञान केंद्र (KVK) से', 'कृषि विज्ञान केंद्र से'],
  ];
  for (const [input, expected] of cases) {
    it(input, () => expect(speakableHindi(input)).toBe(expected));
  }

  it('leaves no digits or symbols for the voice to stumble on', () => {
    expect(speakableHindi('लगभग 1.2°C (संभावित दायरा 0.1 से 2.6°C), सुबह 6:10 के आसपास।')).not.toMatch(/[\d°()]/);
  });
});

describe('buildSpeech', () => {
  it('keeps the message short by dropping lower-priority sentences', () => {
    const speech = buildSpeech(['आज रात पाला पड़ने का खतरा', 'तापमान लगभग 1.2°C', 'अ'.repeat(400), 'चेतावनी की सीमाएँ अभी जाँची जा रही हैं']);
    expect(speech.length).toBeLessThanOrEqual(MAX_SPEECH_CHARS_20S + 1);
    expect(speech.startsWith('आज रात पाला पड़ने का खतरा।')).toBe(true);
    expect(speech).toContain('एक दशमलव दो डिग्री');
    expect(speech).toContain('चेतावनी की सीमाएँ');
  });

  it('always keeps the first sentence even if it is long', () => {
    expect(buildSpeech(['क'.repeat(400)]).length).toBe(401);
  });
});
