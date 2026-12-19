import type { RiskLevel } from '@pala/core';

/**
 * Alert copy deck in Hindi and English. Short sentences, no English jargon in the Hindi, and
 * "पाला" for frost. Every line is listed in docs/HINDI_REVIEW.md and must be read aloud and
 * approved by a Hindi speaker before it is shown to farmers.
 */

export type Lang = 'hi' | 'en';

export const COPY = {
  headline: {
    DANGER: { hi: 'आज रात पाला पड़ने का खतरा', en: 'Frost danger tonight' },
    WATCH: { hi: 'आज रात पाले की आशंका, सतर्क रहें', en: 'Possible frost tonight, stay alert' },
    GREEN: { hi: 'आज रात पाले का खतरा नहीं', en: 'No frost risk tonight' },
    UNKNOWN: { hi: 'आज रात का अनुमान अभी उपलब्ध नहीं', en: "Tonight's estimate is not available yet" },
  },
  minimumLine: {
    hi: 'खेत में सबसे कम तापमान लगभग {min}°C रहने का अनुमान है (संभावित दायरा {low} से {high}°C), {time} के आसपास।',
    en: 'The lowest temperature in your field is expected to be about {min}°C (likely {low} to {high}°C), around {time}.',
  },
  actionsIntro: { hi: 'क्या करें:', en: 'What to do:' },
  noActionsGreen: { hi: 'आज रात कोई विशेष उपाय ज़रूरी नहीं।', en: 'No special action is needed tonight.' },
  askKvk: {
    hi: 'अपने नज़दीकी कृषि विज्ञान केंद्र (KVK) या कृषि अधिकारी से सलाह लें।',
    en: 'Ask your nearest Krishi Vigyan Kendra (KVK) or agriculture officer for advice.',
  },
  uncertain: { hi: 'यह अनुमान पक्का नहीं है; रात में दोबारा देखें।', en: 'This estimate is uncertain; check again later tonight.' },
  degraded: { hi: 'कुछ जानकारी उपलब्ध नहीं है, इसलिए अनुमान कम भरोसेमंद है।', en: 'Some data is missing, so this estimate is less reliable.' },
  sensorOffline: { hi: 'खेत का सेंसर अभी जानकारी नहीं भेज रहा; अनुमान मौसम पूर्वानुमान पर आधारित है।', en: 'The field sensor is not reporting; this estimate relies on the weather forecast.' },
  thresholdsUnverified: { hi: 'चेतावनी की सीमाएँ अभी जाँची जा रही हैं।', en: 'Warning thresholds are still being verified.' },
  sourcePrefix: { hi: 'स्रोत:', en: 'Source:' },
  allClearHeadline: { hi: 'पाले का खतरा टल गया', en: 'All clear' },
  allClearBody: { hi: 'सुबह हो गई है। आज रात के पाले का खतरा अब नहीं है।', en: 'Morning has come. The frost risk for last night has passed.' },
} as const;

/** Temperature for display: one decimal, Western digits (clearer on phones), never "-0.0". */
export function formatTemp(c: number): string {
  const v = Math.round(c * 10) / 10;
  return (Object.is(v, -0) ? 0 : v).toFixed(1);
}

/** IST clock time with a Hindi or English time-of-day word, e.g. "सुबह 5:40" / "5:40 AM". */
export function formatTime(tsUtc: string, lang: Lang): string {
  const ist = new Date(Date.parse(tsUtc) + 330 * 60_000);
  const h24 = ist.getUTCHours();
  const mm = String(ist.getUTCMinutes()).padStart(2, '0');
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  if (lang === 'en') return `${h12}:${mm} ${h24 < 12 ? 'AM' : 'PM'}`;
  const part = h24 >= 4 && h24 < 12 ? 'सुबह' : h24 >= 12 && h24 < 16 ? 'दोपहर' : h24 >= 16 && h24 < 20 ? 'शाम' : 'रात';
  return `${part} ${h12}:${mm}`;
}

export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = values[k];
    if (v === undefined) throw new Error(`missing copy value: ${k}`);
    return v;
  });
}

export function headline(risk: RiskLevel, lang: Lang): string {
  return COPY.headline[risk][lang];
}

/** All copy entries as flat (key, hi, en) rows, for the review record and tests. */
export function copyRows(): { key: string; hi: string; en: string }[] {
  const rows: { key: string; hi: string; en: string }[] = [];
  for (const [k, v] of Object.entries(COPY)) {
    if ('hi' in v) rows.push({ key: k, hi: v.hi, en: v.en });
    else for (const [sub, t] of Object.entries(v)) rows.push({ key: `${k}.${sub}`, hi: (t as { hi: string }).hi, en: (t as { en: string }).en });
  }
  return rows;
}
