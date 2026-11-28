// Fixed labels for the printed prescription, English + patient language.
// DEMO wording: to be checked by native speakers before real use (A9 polish).
export type RxLabels = {
  teleconsultation: string;
  patient: string;
  assessment: string;
  advice: string;
  medicines: string;
  howToTake: string;
  days: string;
  morning: string;
  afternoon: string;
  night: string;
  beforeFood: string;
  afterFood: string;
  anyTime: string;
  alternatives: string;
  dangerTitle: string;
  followUp: (n: number) => string;
  scan: string;
  signed: string;
};

/** English labels as templates ({n}): source for languages without a reviewed table (translated at signing). */
export const EN_LABEL_TEMPLATES = {
  teleconsultation: 'Teleconsultation',
  patient: 'Patient',
  assessment: 'Assessment',
  advice: 'Advice',
  medicines: 'Medicines',
  howToTake: 'How to take',
  days: 'Days',
  morning: 'Morning',
  afternoon: 'Afternoon',
  night: 'Night',
  beforeFood: 'Before food',
  afterFood: 'After food',
  anyTime: 'Any time',
  alternatives: 'If not available, you may take',
  dangerTitle: 'Come back immediately if…',
  followUp: 'See the doctor again in {n} days.',
  scan: 'Scan to verify',
  signed: 'Digitally signed',
} satisfies Record<keyof RxLabels, string>;
export type LabelTemplates = typeof EN_LABEL_TEMPLATES;

export function labelsFromTemplates(t: LabelTemplates): RxLabels {
  return { ...t, followUp: (n) => t.followUp.replace('{n}', String(n)) };
}

export const EN: RxLabels = labelsFromTemplates(EN_LABEL_TEMPLATES);

const HI: RxLabels = {
  teleconsultation: 'टेलीकंसल्टेशन',
  patient: 'मरीज़',
  assessment: 'जाँच',
  advice: 'सलाह',
  medicines: 'दवाइयाँ',
  howToTake: 'कैसे लें',
  days: 'दिन',
  morning: 'सुबह',
  afternoon: 'दोपहर',
  night: 'रात',
  beforeFood: 'खाने से पहले',
  afterFood: 'खाने के बाद',
  anyTime: 'कभी भी',
  alternatives: 'अगर यह न मिले तो यह ले सकते हैं',
  dangerTitle: 'इनमें से कुछ भी हो तो तुरंत वापस आएँ',
  followUp: (n) => `${n} दिन बाद डॉक्टर को फिर से दिखाएँ।`,
  scan: 'जाँचने के लिए स्कैन करें',
  signed: 'डिजिटल हस्ताक्षरित',
};

const TE: RxLabels = {
  teleconsultation: 'టెలీకన్సల్టేషన్',
  patient: 'రోగి',
  assessment: 'పరిశీలన',
  advice: 'సలహా',
  medicines: 'మందులు',
  howToTake: 'ఎలా వేసుకోవాలి',
  days: 'రోజులు',
  morning: 'ఉదయం',
  afternoon: 'మధ్యాహ్నం',
  night: 'రాత్రి',
  beforeFood: 'భోజనానికి ముందు',
  afterFood: 'భోజనం తర్వాత',
  anyTime: 'ఎప్పుడైనా',
  alternatives: 'ఇది దొరకకపోతే, బదులుగా ఇది వేసుకోవచ్చు',
  dangerTitle: 'ఇవి ఉంటే వెంటనే తిరిగి రండి',
  followUp: (n) => `${n} రోజుల తర్వాత మళ్ళీ డాక్టర్‌ను చూపించుకోండి.`,
  scan: 'ధృవీకరించడానికి స్కాన్ చేయండి',
  signed: 'డిజిటల్ సంతకం',
};

const TA: RxLabels = {
  teleconsultation: 'தொலை ஆலோசனை',
  patient: 'நோயாளி',
  assessment: 'மதிப்பீடு',
  advice: 'அறிவுரை',
  medicines: 'மருந்துகள்',
  howToTake: 'எப்படி எடுத்துக்கொள்வது',
  days: 'நாட்கள்',
  morning: 'காலை',
  afternoon: 'மதியம்',
  night: 'இரவு',
  beforeFood: 'சாப்பாட்டுக்கு முன்',
  afterFood: 'சாப்பாட்டுக்குப் பின்',
  anyTime: 'எப்போது வேண்டுமானாலும்',
  alternatives: 'கிடைக்காவிட்டால், இதை எடுத்துக்கொள்ளலாம்',
  dangerTitle: 'இவை இருந்தால் உடனே திரும்ப வாருங்கள்',
  followUp: (n) => `${n} நாட்களில் மீண்டும் மருத்துவரைப் பாருங்கள்.`,
  scan: 'சரிபார்க்க ஸ்கேன் செய்யுங்கள்',
  signed: 'டிஜிட்டல் கையொப்பம்',
};

/** Reviewed patient-language labels (hi/te/ta); other languages use labels translated at signing (snapshot). */
export function labelsFor(lang: string, snapshot?: Partial<LabelTemplates> | null): RxLabels | null {
  const reviewed = ({ 'hi-IN': HI, 'te-IN': TE, 'ta-IN': TA } as Record<string, RxLabels>)[lang];
  if (reviewed) return reviewed;
  if (lang === 'en-IN' || !snapshot) return null;
  return labelsFromTemplates({ ...EN_LABEL_TEMPLATES, ...snapshot });
}

/** "1-0-1" → [true,false,true] */
export const slotsOf = (frequency: string): [boolean, boolean, boolean] => {
  const p = frequency.split('-').map((x) => x === '1');
  return [!!p[0], !!p[1], !!p[2]];
};

/** Leading count in a dose ("1 tablet", "½ tab", "2 puffs") for the per-slot icon; null if unknown. */
export function doseCount(dose: string): string | null {
  const m = /^\s*(\d+(?:\.\d+)?|½|¼|¾)/.exec(dose);
  return m ? m[1]! : null;
}
