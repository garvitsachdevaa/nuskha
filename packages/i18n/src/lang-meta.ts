// OWNER: Garvit. One registry describing every UI language (spec §4.1). Pickers, fonts, RTL,
// "translation under review" badges and speech fallbacks all read from here; nothing in the UI may
// assume Telugu/Hindi/English.
// Pure data (no JSON imports) so client components can use it without shipping every string file:
// import from '@nuskha/i18n/lang-meta' in client code.

export type Script =
  | 'latin'
  | 'deva'
  | 'beng'
  | 'gujr'
  | 'guru'
  | 'knda'
  | 'mlym'
  | 'orya'
  | 'taml'
  | 'telu'
  | 'olck'
  | 'arab-naskh'
  | 'arab-nastaliq';

export type LangMeta = {
  code: string;
  /** Name in its own script (what a patient recognises). */
  endonym: string;
  englishName: string;
  script: Script;
  dir: 'ltr' | 'rtl';
  /** reviewed = hand-authored + checked; ai-draft = AI translation awaiting native-speaker review. */
  status: 'reviewed' | 'ai-draft';
  /** A configured speech vendor (Sarvam) can speak / hear it. Others: operator reads aloud. */
  tts: boolean;
  stt: boolean;
  /** Patient-app strings exist (else the PWA shows English with a "Shown in English" note). */
  patientUi: boolean;
  /** Region codes where this is a default suggestion (e.g. TS = Telangana). */
  regions: string[];
  /** Approx. speakers in India, millions (Census 2011). Orders the kiosk picker. */
  speakersM: number;
};

const SARVAM = new Set(['bn-IN', 'en-IN', 'gu-IN', 'hi-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'or-IN', 'pa-IN', 'ta-IN', 'te-IN']);
const REVIEWED = new Set(['te-IN', 'hi-IN', 'en-IN']);
/** Languages whose JSON has `patient.*` strings (kept in sync by lang-meta.test.ts). */
const PATIENT_UI = new Set(['te-IN', 'hi-IN', 'en-IN']);

type Row = [code: string, endonym: string, englishName: string, script: Script, speakersM: number, regions?: string[]];
const ROWS: Row[] = [
  ['as-IN', 'অসমীয়া', 'Assamese', 'beng', 15],
  ['bn-IN', 'বাংলা', 'Bengali', 'beng', 97],
  ['brx-IN', 'बड़ो', 'Bodo', 'deva', 1.5],
  ['doi-IN', 'डोगरी', 'Dogri', 'deva', 2.6],
  ['en-IN', 'English', 'English', 'latin', 0.3, ['TS']],
  ['gu-IN', 'ગુજરાતી', 'Gujarati', 'gujr', 55],
  ['hi-IN', 'हिन्दी', 'Hindi', 'deva', 528, ['TS']],
  ['kn-IN', 'ಕನ್ನಡ', 'Kannada', 'knda', 44],
  ['kok-IN', 'कोंकणी', 'Konkani', 'deva', 2.3],
  ['ks-IN', 'کٲشُر', 'Kashmiri', 'arab-naskh', 6.8],
  ['mai-IN', 'मैथिली', 'Maithili', 'deva', 13.6],
  ['ml-IN', 'മലയാളം', 'Malayalam', 'mlym', 35],
  ['mni-IN', 'মৈতৈলোন্', 'Manipuri', 'beng', 1.8], // mni.json is Bengali script
  ['mr-IN', 'मराठी', 'Marathi', 'deva', 83],
  ['ne-IN', 'नेपाली', 'Nepali', 'deva', 2.9],
  ['or-IN', 'ଓଡ଼ିଆ', 'Odia', 'orya', 38],
  ['pa-IN', 'ਪੰਜਾਬੀ', 'Punjabi', 'guru', 33],
  ['sa-IN', 'संस्कृतम्', 'Sanskrit', 'deva', 0.03],
  ['sat-IN', 'ᱥᱟᱱᱛᱟᱲᱤ', 'Santali', 'olck', 7.4],
  ['sd-IN', 'سنڌي', 'Sindhi', 'arab-naskh', 2.8],
  ['ta-IN', 'தமிழ்', 'Tamil', 'taml', 69],
  ['te-IN', 'తెలుగు', 'Telugu', 'telu', 81, ['TS', 'AP']],
  ['ur-IN', 'اردو', 'Urdu', 'arab-nastaliq', 51, ['TS']],
];

export const LANG_META: Record<string, LangMeta> = Object.fromEntries(
  ROWS.map(([code, endonym, englishName, script, speakersM, regions]) => [
    code,
    {
      code,
      endonym,
      englishName,
      script,
      dir: script.startsWith('arab') ? 'rtl' : 'ltr',
      status: REVIEWED.has(code) ? 'reviewed' : 'ai-draft',
      tts: SARVAM.has(code),
      stt: SARVAM.has(code),
      patientUi: PATIENT_UI.has(code),
      regions: regions ?? [],
      speakersM,
    } satisfies LangMeta,
  ]),
);

export const REVIEWED_LANGS = ROWS.map((r) => r[0]).filter((c) => REVIEWED.has(c));

/** Meta for a code; unknown codes get English (never throws). */
export const langMeta = (code: string | null | undefined): LangMeta => LANG_META[code ?? ''] ?? LANG_META['en-IN']!;
export const scriptOf = (code: string): Script => langMeta(code).script;
export const isRtl = (code: string): boolean => langMeta(code).dir === 'rtl';
/** BCP-47 tag for the `lang` attribute (drops "-IN": `te`, `ur`, `sat`). */
export const htmlLang = (code: string): string => langMeta(code).code.split('-')[0]!;
