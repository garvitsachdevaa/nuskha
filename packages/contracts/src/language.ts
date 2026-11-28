// All 22 languages in the Indian Eighth Schedule, plus English (en-IN) for the kiosk baseline.
// Fully-translated for the demo: hi-IN, te-IN, en-IN. Others listed so the booth can accept them
// once translations are reviewed by native speakers (see @nuskha/i18n `isFullySupported`).
export const LANGS = [
  'as-IN', // Assamese
  'bn-IN', // Bengali
  'brx-IN', // Bodo
  'doi-IN', // Dogri
  'en-IN', // English
  'gu-IN', // Gujarati
  'hi-IN', // Hindi
  'kn-IN', // Kannada
  'kok-IN', // Konkani
  'ks-IN', // Kashmiri
  'mai-IN', // Maithili
  'ml-IN', // Malayalam
  'mni-IN', // Manipuri (Meitei)
  'mr-IN', // Marathi
  'ne-IN', // Nepali
  'or-IN', // Odia
  'pa-IN', // Punjabi
  'sa-IN', // Sanskrit
  'sat-IN', // Santali
  'sd-IN', // Sindhi
  'ta-IN', // Tamil
  'te-IN', // Telugu
  'ur-IN', // Urdu
] as const;
export type LangCode = (typeof LANGS)[number];

export const LANG_NAMES: Record<LangCode, string> = {
  'as-IN': 'অসমীয়া',
  'bn-IN': 'বাংলা',
  'brx-IN': 'बड़ो',
  'doi-IN': 'डोगरी',
  'en-IN': 'English',
  'gu-IN': 'ગુજરાતી',
  'hi-IN': 'हिन्दी',
  'kn-IN': 'ಕನ್ನಡ',
  'kok-IN': 'कोंकणी',
  'ks-IN': 'کٲشُر',
  'mai-IN': 'मैथिली',
  'ml-IN': 'മലയാളം',
  'mni-IN': 'মৈতৈলোন্',
  'mr-IN': 'मराठी',
  'ne-IN': 'नेपाली',
  'or-IN': 'ଓଡ଼ିଆ',
  'pa-IN': 'ਪੰਜਾਬੀ',
  'sa-IN': 'संस्कृतम्',
  'sat-IN': 'ᱥᱟᱱᱛᱟᱲᱤ',
  'sd-IN': 'سنڌي',
  'ta-IN': 'தமிழ்',
  'te-IN': 'తెలుగు',
  'ur-IN': 'اردو',
};
