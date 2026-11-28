export const LANGS = ['hi-IN', 'te-IN', 'en-IN', 'ta-IN'] as const;
export type LangCode = (typeof LANGS)[number];
export const LANG_NAMES: Record<LangCode, string> = {
  'hi-IN': 'हिन्दी', 'te-IN': 'తెలుగు', 'en-IN': 'English', 'ta-IN': 'தமிழ்',
};
