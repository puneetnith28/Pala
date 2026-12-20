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
  'actions.none': { hi: 'आज रात कोई विशेष उपाय ज़रूरी नहीं।', en: 'No special action is needed tonight.' },
  'actions.source': { hi: 'स्रोत', en: 'Source' },
  'actions.kvk': { hi: 'अपने नज़दीकी कृषि विज्ञान केंद्र (KVK) से सलाह लें।', en: 'Ask your nearest Krishi Vigyan Kendra (KVK) for advice.' },
  'hero.title': { hi: 'आज रात', en: 'Tonight' },
  'hero.rising': { hi: 'खतरा बढ़ सकता है; अगली जाँच में पुष्टि होगी', en: 'Risk may rise; confirming on the next run' },
  'hero.provisional': { hi: 'पहला अनुमान; अगली जाँच में पुष्टि होगी', en: 'First estimate; confirming on the next run' },
  'chart.afterSunset': { hi: 'आज रात की रीडिंग सूर्यास्त के बाद दिखेंगी', en: 'Tonight’s readings appear after sunset' },
  'hero.unverified': { hi: 'तापमान सीमाएँ अभी जाँची नहीं गई हैं', en: 'Thresholds not yet verified' },
  'hero.why': { hi: 'कारण', en: 'Why' },
  'hero.updated': { hi: 'अनुमान का समय', en: 'Estimate for' },
  'voice.play': { hi: 'आवाज़ में सुनें', en: 'Play voice alert' },
  'voice.polly': { hi: 'आवाज़: Amazon Polly', en: 'Spoken by Amazon Polly' },
  'age.lastReading': { hi: 'आख़िरी रीडिंग', en: 'Last reading' },
  'state.waiting': { hi: 'पहली रीडिंग का इंतज़ार है', en: 'Waiting for the first reading' },
  'state.apiDown': { hi: 'Pala सर्वर से संपर्क नहीं हो पा रहा', en: 'Cannot reach the Pala server' },
  'state.retry': { hi: 'फिर से कोशिश करें', en: 'Retry' },
  'state.stale': { hi: 'रीडिंग पुरानी है', en: 'Reading is old' },
  'state.badResponse': { hi: 'सर्वर से अनपेक्षित जवाब मिला', en: 'The server sent an unexpected response' },
  'state.waitingHint': { hi: 'सेंसर या सिम्युलेटर चालू करें; पहली रीडिंग आते ही अनुमान दिखेगा।', en: 'Start the probe or the simulator; the estimate appears with the first readings.' },
  'state.waitingDemo': { hi: 'डेमो नियंत्रण खोलें और कोई रात चलाएँ', en: 'Open the demo controls and play a night' },
  'state.offline': { hi: 'सेंसर से रीडिंग नहीं आ रही', en: 'The sensor is not reporting' },
  'state.lastGood': { hi: 'नीचे दिखाई गई जानकारी पुरानी हो सकती है।', en: 'The information below may be out of date.' },
  'state.degraded': { hi: 'आज का अनुमान कम भरोसेमंद है', en: 'Less reliable tonight' },
} as const satisfies Record<string, Record<Lang, string>>;

export type CopyKey = keyof typeof COPY;

export function t(key: CopyKey, lang: Lang): string {
  return COPY[key][lang];
}
