/**
 * Turns a Hindi alert into speech-friendly text: numbers, temperatures and clock times become
 * Hindi words, symbols are spelled out, and the message is kept under about 20 seconds by
 * dropping lower-priority sentences. Pauses come from sentence breaks ("।").
 */

/** Hindi number words 0-59 (irregular, so listed in full). */
const HINDI_0_59 = [
  'शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ',
  'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस',
  'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास',
  'पचास', 'इक्यावन', 'बावन', 'तिरपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
] as const;

/** Whole number 0-59 in Hindi words; larger values stay as digits (Polly reads them). */
export function hindiInteger(n: number): string {
  return Number.isInteger(n) && n >= 0 && n < HINDI_0_59.length ? HINDI_0_59[n]! : String(n);
}

/** "1.2" -> "एक दशमलव दो", "-0.5" -> "माइनस शून्य दशमलव पाँच". Decimal digits are read one by one. */
export function hindiDecimal(text: string): string {
  const negative = text.startsWith('-');
  const [whole, frac] = text.replace(/^-/, '').split('.');
  const words = [hindiInteger(Number(whole)), ...(frac ? ['दशमलव', ...frac.split('').map((d) => hindiInteger(Number(d)))] : [])].join(' ');
  return negative ? `माइनस ${words}` : words;
}

/** "सुबह 5:40" -> "सुबह पाँच बजकर चालीस मिनट"; ":00" -> "बजे". */
export function hindiClock(hours: number, minutes: number): string {
  return minutes === 0 ? `${hindiInteger(hours)} बजे` : `${hindiInteger(hours)} बजकर ${hindiInteger(minutes)} मिनट`;
}

export function speakableHindi(text: string): string {
  return text
    .replace(/\(KVK\)/g, '')
    .replace(/(\d{1,2}):(\d{2})/g, (_, h: string, m: string) => hindiClock(Number(h), Number(m)))
    .replace(/(\d+)-(\d+)\s*जगह/g, (_, a: string, b: string) => `${hindiInteger(Number(a))} से ${hindiInteger(Number(b))} जगह`)
    .replace(/(-?\d+(?:\.\d+)?)\s*°C/g, (_, n: string) => `${hindiDecimal(n)} डिग्री`)
    .replace(/(\d+)\.\s/g, '') // list numbering "1. " is not read aloud
    .replace(/-?\d+(?:\.\d+)?/g, (n) => hindiDecimal(n))
    .replace(/[;:]/g, '।')
    .replace(/[()]/g, ',')
    .replace(/\s*,\s*(,\s*)+/g, ', ')
    .replace(/\s+,/g, ',')
    .replace(/,\s*।/g, '।')
    .replace(/,(?=\S)/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/\s+।/g, '।')
    .trim();
}

/** About 20 seconds of Hindi speech at Polly's default rate. */
export const MAX_SPEECH_CHARS_20S = 320;

/**
 * Builds the spoken message from prioritised Hindi sentences: earlier sentences are always kept,
 * later ones are dropped if the message would run past about 20 seconds.
 */
export function buildSpeech(sentences: readonly string[], maxChars = MAX_SPEECH_CHARS_20S): string {
  const spoken = sentences.map(speakableHindi).filter((s) => s.length > 0);
  const kept: string[] = [];
  for (const s of spoken) {
    const next = [...kept, s].join('। ');
    if (kept.length > 0 && next.length > maxChars) continue;
    kept.push(s);
  }
  return `${kept.join('। ').replace(/।\s*।/g, '।')}।`.replace(/।।$/, '।');
}
