/**
 * Dashboard labels in Hindi and English (docs/UX.md copy deck). Every Hindi line here is listed
 * in docs/HINDI_REVIEW.md and is pending native-speaker review. Alert text itself is not here:
 * it comes from the agent's draft and the cited advisories.
 */
export type Lang = 'hi' | 'en';

export const COPY = {
  'nav.tonight': { hi: 'आज रात', en: 'Tonight' },
  'nav.why': { hi: 'अनुमान कैसे बना', en: 'Why' },
  'nav.evidence': { hi: 'जाँच के नतीजे', en: 'Evidence' },
  'risk.GREEN': { hi: 'खतरा नहीं', en: 'No risk' },
  'risk.WATCH': { hi: 'सतर्क रहें', en: 'Watch' },
  'risk.DANGER': { hi: 'पाले का खतरा', en: 'Frost danger' },
  'risk.UNKNOWN': { hi: 'अनुमान उपलब्ध नहीं', en: 'Not available' },
  'hero.lowest': { hi: 'सबसे कम तापमान का अनुमान', en: 'Lowest temperature expected' },
  'hero.range': { hi: 'संभावित दायरा', en: 'Likely range' },
  'hero.at': { hi: 'लगभग इस समय', en: 'At about' },
  'hero.forecast': { hi: 'मौसम पूर्वानुमान के अनुसार', en: 'Forecast says' },
  'actions.title': { hi: 'अभी क्या करें', en: 'What to do' },
  'voice.play': { hi: 'आवाज़ में सुनें', en: 'Play voice alert' },
  'age.lastReading': { hi: 'आख़िरी रीडिंग', en: 'Last reading' },
  'state.waiting': { hi: 'पहली रीडिंग का इंतज़ार है', en: 'Waiting for the first reading' },
  'state.apiDown': { hi: 'Pala सर्वर से संपर्क नहीं हो पा रहा', en: 'Cannot reach the Pala server' },
  'state.retry': { hi: 'फिर से कोशिश करें', en: 'Retry' },
  'state.stale': { hi: 'रीडिंग पुरानी है', en: 'Reading is old' },
  'state.degraded': { hi: 'आज का अनुमान कम भरोसेमंद है', en: 'Less reliable tonight' },
} as const satisfies Record<string, Record<Lang, string>>;

export type CopyKey = keyof typeof COPY;

export function t(key: CopyKey, lang: Lang): string {
  return COPY[key][lang];
}
