// Call engine (Abhinav, A6): scripted phone calls for the phone simulator (and real telephony in A8).
// - RX_EXPLAIN: disclosure → medicines → repeat? → teach-back → reminders opt-in (only after signing, R4).
// - DOCTOR_QUESTION: the doctor's question when the patient has left the booth (A3).
// - CONSENT: "Dr. X wants to see your records again" (G6 access request, R11/R12).
// R14: every script's first step is the AI disclosure. "stop" / "stop calls" at any gather ends the call
// and stops future calls.
import { createHash } from 'node:crypto';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { prisma, type CallLog, type Prisma } from '@nuskha/db';
import { emitRealtime, providers, KeyNotSetError, translateForPatient } from '@nuskha/providers';
import { ROOMS } from '@nuskha/contracts';
import { auditLog, SYSTEM } from './audit';
import { answerAccessRequest, type AccessRequestScript } from './access';
import { hasConsent, recordConsent } from './consent';

// ---------------------------------------------------------------------------
// Script model
// ---------------------------------------------------------------------------
export type Seg = { text: string; textEn?: string; audioUrl: string };
export type Expect = 'YES_NO' | 'REPEAT_OR_NEXT' | 'TEACHBACK' | 'TAKEN' | 'FEELING' | 'FREE';
export type Outcome =
  | 'YES' | 'NO' | 'REPEAT' | 'CORRECT' | 'WRONG' | 'BETTER' | 'SAME' | 'WORSE' | 'DANGER' | 'UNCLEAR' | 'STOP' | 'DEFAULT';
export type Effect =
  | 'REMINDER_OPT_IN' | 'TEACHBACK_FAILED' | 'STOP_CALLS' | 'SAVE_DOCTOR_ANSWER' | 'ACCESS_ALLOW' | 'ACCESS_DENY'
  | 'REMINDER_TAKEN' | 'BOOK_APPOINTMENT' | 'DANGER_ALERT' | 'HUMAN_CALLBACK';
export type Step = {
  id: string;
  say: Seg[];
  gather?: { kind: 'speech' | 'dtmf' | 'both'; expect: Expect };
  on?: Partial<Record<Outcome, string>>; // next step id
  end?: boolean;
  effect?: Effect;
  /** TEACHBACK steps: the item the patient must describe (English, for the teach-back agent). */
  teachback?: { itemId: string; description: string };
};
export type CallScriptDoc = {
  kind: 'RX_EXPLAIN' | 'DOCTOR_QUESTION' | 'ACCESS_REQUEST' | 'REMINDER' | 'CHECKIN';
  version: 1;
  language: string;
  steps: Step[];
  meta: { lastPlacedAt?: string; prescriptionId?: string; qaId?: string; caseId?: string; doctorId?: string; [k: string]: unknown };
  // ACCESS_REQUEST keeps G6's top-level fields (caseId, doctorId, doctorName) so answerAccessRequest works.
  [extra: string]: unknown;
};

/** Text-to-speech used while building scripts: returns an audio URL, or '' when TTS is unavailable. */
export type Speak = (text: string, language: string) => Promise<string>;

export const MAX_ATTEMPTS = 3; // first try + 2 retries
export const RETRY_AFTER_MS = 2 * 60_000;
export const RING_TIMEOUT_MS = 60_000;
const MAX_UNCLEAR_REPEATS = 2;

// ---------------------------------------------------------------------------
// Fixed phrases (DEMO wording, to be checked by native speakers in A9)
// ---------------------------------------------------------------------------
type Phrases = {
  disclose: (name: string, doctor: string) => string;
  repeatPrompt: string;
  teachback: (med: string) => string;
  praise: string;
  reexplain: string;
  teachbackFlag: string;
  optin: string;
  optinYes: string;
  goodbye: string;
  stopped: string;
  didntGetThat: string;
  doctorQuestionIntro: (doctor: string) => string;
  answerPrompt: string;
  answerThanks: string;
  accessAsk: (doctor: string) => string;
  accessAllowed: string;
  accessDenied: string;
};

// English call phrases as templates ({name}, {doctor}, {med}): the source for every language without a
// reviewed table (machine-translated at runtime, see translateTemplates) and for English itself.
export const EN_CALL_TEMPLATES = {
  disclose: "Namaste {name}. This is Nuskha's automated assistant, calling on behalf of {doctor}. This call is recorded.",
  repeatPrompt: "Press 1 or say 'repeat' to hear this again. Press 2 to continue.",
  teachback: "To make sure it's clear, can you tell me how you will take {med}?",
  praise: "That's right. Well done.",
  reexplain: 'Let me explain that medicine once more.',
  teachbackFlag: 'Thank you. A health worker will call you to go over your medicines again.',
  optin: "Would you like calls to remind you to take your medicines and to check how you're feeling? Press 1 for yes, 2 for no.",
  optinYes: "Thank you. We will call you at medicine times. Say 'stop calls' at any time to stop.",
  goodbye: 'Thank you. Take care. Goodbye.',
  stopped: 'Okay, we will not call you again. Goodbye.',
  didntGetThat: "Sorry, I didn't catch that.",
  doctorQuestionIntro: '{doctor} has a question for you.',
  answerPrompt: 'Please say your answer after the beep. Or press 1 for yes, 2 for no.',
  answerThanks: 'Thank you. Your answer has been sent to the doctor.',
  accessAsk: '{doctor} wants to see your health records again for your follow-up. Press 1 to allow, or 2 to not allow.',
  accessAllowed: 'Thank you. The doctor can see your records again.',
  accessDenied: 'Okay. The doctor will not see your records. Goodbye.',
} satisfies Record<keyof Phrases, string>;

export const fill = (tpl: string, vars: Record<string, string>) => tpl.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);

function phrasesFromTemplates(t: Record<keyof Phrases, string>): Phrases {
  return {
    ...t,
    disclose: (name, doctor) => fill(t.disclose, { name, doctor }),
    teachback: (med) => fill(t.teachback, { med }),
    doctorQuestionIntro: (doctor) => fill(t.doctorQuestionIntro, { doctor }),
    accessAsk: (doctor) => fill(t.accessAsk, { doctor }),
  };
}

const EN: Phrases = phrasesFromTemplates(EN_CALL_TEMPLATES);
const HI: Phrases = {
  disclose: (n, d) => `नमस्ते ${n}। यह नुस्खा का स्वचालित सहायक है, ${d} की ओर से कॉल कर रहा है। यह कॉल रिकॉर्ड की जा रही है।`,
  repeatPrompt: "दोबारा सुनने के लिए 1 दबाएँ या 'दोबारा' बोलें। आगे बढ़ने के लिए 2 दबाएँ।",
  teachback: (m) => `यह पक्का करने के लिए कि बात साफ़ है, क्या आप बता सकते हैं कि आप ${m} कैसे लेंगे?`,
  praise: 'बिल्कुल सही। बहुत अच्छे।',
  reexplain: 'आइए इस दवा को एक बार फिर समझते हैं।',
  teachbackFlag: 'धन्यवाद। एक स्वास्थ्य कार्यकर्ता आपको दवाइयाँ फिर से समझाने के लिए कॉल करेंगे।',
  optin: 'क्या आप चाहेंगे कि हम आपको दवा लेने की याद दिलाने और आपका हाल पूछने के लिए कॉल करें? हाँ के लिए 1, नहीं के लिए 2 दबाएँ।',
  optinYes: "धन्यवाद। हम दवा के समय आपको कॉल करेंगे। कॉल बंद करने के लिए कभी भी 'कॉल बंद' बोलें।",
  goodbye: 'धन्यवाद। अपना ध्यान रखें। नमस्ते।',
  stopped: 'ठीक है, हम आपको दोबारा कॉल नहीं करेंगे। नमस्ते।',
  didntGetThat: 'माफ़ कीजिए, समझ नहीं आया।',
  doctorQuestionIntro: (d) => `${d} आपसे एक सवाल पूछना चाहते हैं।`,
  answerPrompt: 'बीप के बाद अपना जवाब बोलें। या हाँ के लिए 1, नहीं के लिए 2 दबाएँ।',
  answerThanks: 'धन्यवाद। आपका जवाब डॉक्टर को भेज दिया गया है।',
  accessAsk: (d) => `${d} आपके फ़ॉलो-अप के लिए आपके स्वास्थ्य रिकॉर्ड फिर से देखना चाहते हैं। अनुमति देने के लिए 1, न देने के लिए 2 दबाएँ।`,
  accessAllowed: 'धन्यवाद। डॉक्टर अब आपके रिकॉर्ड फिर से देख सकते हैं।',
  accessDenied: 'ठीक है। डॉक्टर आपके रिकॉर्ड नहीं देखेंगे। नमस्ते।',
};
const TE: Phrases = {
  disclose: (n, d) => `నమస్తే ${n}. ఇది నుస్ఖా ఆటోమేటెడ్ అసిస్టెంట్, ${d} తరఫున కాల్ చేస్తోంది. ఈ కాల్ రికార్డ్ చేయబడుతోంది.`,
  repeatPrompt: "మళ్ళీ వినడానికి 1 నొక్కండి లేదా 'మళ్ళీ' అని చెప్పండి. కొనసాగడానికి 2 నొక్కండి.",
  teachback: (m) => `అర్థమైందో లేదో చూడడానికి, మీరు ${m} ఎలా వేసుకుంటారో చెప్పగలరా?`,
  praise: 'సరిగ్గా చెప్పారు. చాలా బాగుంది.',
  reexplain: 'ఆ మందు గురించి మరోసారి వివరిస్తాను.',
  teachbackFlag: 'ధన్యవాదాలు. మీ మందుల గురించి మళ్ళీ వివరించడానికి ఒక ఆరోగ్య కార్యకర్త మీకు కాల్ చేస్తారు.',
  optin: 'మందులు వేసుకోవడం గుర్తు చేయడానికి, మీ ఆరోగ్యం ఎలా ఉందో అడగడానికి మేము కాల్ చేయాలా? అవును అయితే 1, వద్దు అయితే 2 నొక్కండి.',
  optinYes: "ధన్యవాదాలు. మందుల సమయంలో మేము మీకు కాల్ చేస్తాము. కాల్స్ ఆపాలంటే ఎప్పుడైనా 'కాల్స్ ఆపండి' అని చెప్పండి.",
  goodbye: 'ధన్యవాదాలు. జాగ్రత్తగా ఉండండి. నమస్కారం.',
  stopped: 'సరే, మేము మీకు మళ్ళీ కాల్ చేయము. నమస్కారం.',
  didntGetThat: 'క్షమించండి, అర్థం కాలేదు.',
  doctorQuestionIntro: (d) => `${d} మిమ్మల్ని ఒక ప్రశ్న అడగాలనుకుంటున్నారు.`,
  answerPrompt: 'బీప్ తర్వాత మీ సమాధానం చెప్పండి. లేదా అవును అయితే 1, కాదు అయితే 2 నొక్కండి.',
  answerThanks: 'ధన్యవాదాలు. మీ సమాధానం డాక్టర్‌కు పంపబడింది.',
  accessAsk: (d) => `మీ ఫాలో-అప్ కోసం ${d} మీ ఆరోగ్య రికార్డులను మళ్ళీ చూడాలనుకుంటున్నారు. అనుమతించడానికి 1, అనుమతించకపోతే 2 నొక్కండి.`,
  accessAllowed: 'ధన్యవాదాలు. డాక్టర్ ఇప్పుడు మీ రికార్డులను మళ్ళీ చూడగలరు.',
  accessDenied: 'సరే. డాక్టర్ మీ రికార్డులను చూడరు. నమస్కారం.',
};
const TA: Phrases = {
  disclose: (n, d) => `வணக்கம் ${n}. இது நுஸ்கா தானியங்கி உதவியாளர், ${d} சார்பாக அழைக்கிறது. இந்த அழைப்பு பதிவு செய்யப்படுகிறது.`,
  repeatPrompt: "மீண்டும் கேட்க 1 அழுத்துங்கள் அல்லது 'மீண்டும்' என்று சொல்லுங்கள். தொடர 2 அழுத்துங்கள்.",
  teachback: (m) => `தெளிவாக இருக்கிறதா என்று பார்க்க, நீங்கள் ${m} எப்படி எடுத்துக்கொள்வீர்கள் என்று சொல்ல முடியுமா?`,
  praise: 'சரியாகச் சொன்னீர்கள். மிகவும் நல்லது.',
  reexplain: 'அந்த மருந்தை மீண்டும் ஒருமுறை விளக்குகிறேன்.',
  teachbackFlag: 'நன்றி. உங்கள் மருந்துகளை மீண்டும் விளக்க ஒரு சுகாதாரப் பணியாளர் உங்களை அழைப்பார்.',
  optin: 'மருந்து எடுத்துக்கொள்ள நினைவூட்டவும், உங்கள் உடல்நிலையைக் கேட்கவும் நாங்கள் அழைக்கலாமா? ஆம் என்றால் 1, வேண்டாம் என்றால் 2 அழுத்துங்கள்.',
  optinYes: "நன்றி. மருந்து நேரங்களில் உங்களை அழைப்போம். நிறுத்த எப்போது வேண்டுமானாலும் 'அழைப்புகளை நிறுத்து' என்று சொல்லுங்கள்.",
  goodbye: 'நன்றி. உடல்நலத்தைக் கவனித்துக்கொள்ளுங்கள். வணக்கம்.',
  stopped: 'சரி, நாங்கள் மீண்டும் அழைக்க மாட்டோம். வணக்கம்.',
  didntGetThat: 'மன்னிக்கவும், புரியவில்லை.',
  doctorQuestionIntro: (d) => `${d} உங்களிடம் ஒரு கேள்வி கேட்க விரும்புகிறார்.`,
  answerPrompt: 'பீப் ஒலிக்குப் பிறகு உங்கள் பதிலைச் சொல்லுங்கள். அல்லது ஆம் என்றால் 1, இல்லை என்றால் 2 அழுத்துங்கள்.',
  answerThanks: 'நன்றி. உங்கள் பதில் மருத்துவருக்கு அனுப்பப்பட்டது.',
  accessAsk: (d) => `உங்கள் தொடர் சிகிச்சைக்காக ${d} உங்கள் சுகாதாரப் பதிவுகளை மீண்டும் பார்க்க விரும்புகிறார். அனுமதிக்க 1, அனுமதிக்காவிட்டால் 2 அழுத்துங்கள்.`,
  accessAllowed: 'நன்றி. மருத்துவர் இப்போது உங்கள் பதிவுகளை மீண்டும் பார்க்கலாம்.',
  accessDenied: 'சரி. மருத்துவர் உங்கள் பதிவுகளைப் பார்க்க மாட்டார். வணக்கம்.',
};
export const CALL_PHRASES: Record<string, Phrases> = { 'en-IN': EN, 'hi-IN': HI, 'te-IN': TE, 'ta-IN': TA };
export const phrasesFor = (lang: string): Phrases => CALL_PHRASES[lang] ?? EN;
export const ENGLISH_PHRASES = EN;

// ---------------------------------------------------------------------------
// All 22 scheduled languages: reviewed tables first (en/hi/te/ta); any other language gets the English
// templates machine-translated by the translate provider (Sarvam or the LLM), with placeholders protected.
// A phrase whose placeholders don't survive translation, or any translation failure / missing key, falls
// back to English for that phrase, so calls never break. Results are cached per language and provider.
// ---------------------------------------------------------------------------
const PLACEHOLDER = (i: number) => `[[${i}]]`;
const templateCache = new Map<string, Promise<{ templates: Record<string, string>; translated: boolean }>>();

export async function translateTemplates<T extends Record<string, string>>(
  templates: T,
  lang: string,
  namespace: string,
): Promise<{ templates: T; translated: boolean }> {
  if (lang === 'en-IN') return { templates, translated: false };
  const key = `${namespace}|${lang}|${process.env.TRANSLATE_PROVIDER || 'auto'}`;
  let pending = templateCache.get(key);
  if (!pending) {
    pending = (async () => {
      const out: Record<string, string> = {};
      let translated = false;
      let failed = false;
      await Promise.all(
        Object.entries(templates).map(async ([k, tpl]) => {
          if (!tpl.trim()) return void (out[k] = tpl);
          const vars: string[] = [];
          const masked = tpl.replace(/\{(\w+)\}/g, (_m, v: string) => {
            vars.push(v);
            return PLACEHOLDER(vars.length);
          });
          try {
            // Phone phrases for every patient in this language: meaning kept, respectful, gender-neutral.
            const t = await translateForPatient(masked, { to: lang as 'hi-IN', context: { kind: 'call' } });
            const intact = vars.every((_v, i) => t.split(PLACEHOLDER(i + 1)).length === 2);
            if (intact && t.trim()) {
              out[k] = vars.reduce((acc, v, i) => acc.replace(PLACEHOLDER(i + 1), `{${v}}`), t);
              translated = true;
            } else out[k] = tpl;
          } catch (e) {
            if (!(e instanceof KeyNotSetError)) failed = true; // transient/provider error: don't cache
            out[k] = tpl;
          }
        }),
      );
      if (failed) templateCache.delete(key);
      return { templates: out, translated };
    })();
    templateCache.set(key, pending);
  }
  const r = await pending;
  return { templates: r.templates as T, translated: r.translated };
}

/** Call phrases for any language: reviewed table, else machine-translated English templates, else English. */
export async function callPhrases(lang: string): Promise<Phrases> {
  const reviewed = CALL_PHRASES[lang];
  if (reviewed) return reviewed;
  return phrasesFromTemplates((await translateTemplates(EN_CALL_TEMPLATES, lang, 'calls')).templates);
}

// ---------------------------------------------------------------------------
// Pure script builders
// ---------------------------------------------------------------------------
type Line = { text: string; textEn?: string };
const seg = async (speak: Speak, lang: string, l: Line): Promise<Seg> => ({
  text: l.text,
  ...(l.textEn && l.textEn !== l.text ? { textEn: l.textEn } : {}),
  audioUrl: await speak(l.text, lang),
});

export type RxExplainInput = {
  language: string; // language of the signed segments (patient language, or en-IN if translation was unavailable)
  patientFirstName: string;
  doctorName: string;
  segments: { id: string; text: string }[]; // from the signed prescription (condition, med_<id>, alternatives, advice, danger, closing)
  segmentsEn: Record<string, string>; // English source for captions, by segment id (may be partial)
  items: { id: string; generic: string; frequency: string; durationDays: number; description: string }[];
};

/** Most complex medicine = most doses per day, then the longest course. */
export function teachbackTarget(items: RxExplainInput['items']) {
  const doses = (f: string) => f.split('-').filter((x) => x === '1').length;
  return [...items].sort((a, b) => doses(b.frequency) - doses(a.frequency) || b.durationDays - a.durationDays)[0];
}

export async function buildRxExplainSteps(input: RxExplainInput, speak: Speak): Promise<Step[]> {
  const L = input.language;
  const P = await callPhrases(L);
  const line = (key: Exclude<keyof Phrases, 'disclose' | 'teachback' | 'doctorQuestionIntro' | 'accessAsk'>): Line => ({
    text: P[key],
    textEn: EN[key],
  });
  const bySeg = new Map(input.segments.map((s) => [s.id, s]));
  const content = ['condition', ...input.items.map((i) => `med_${i.id}`), 'alternatives', 'advice', 'danger'].filter((id) => bySeg.has(id));
  const target = teachbackTarget(input.items);

  const say = (lines: Line[]) => Promise.all(lines.map((l) => seg(speak, L, l)));
  const contentLine = (id: string): Line => ({ text: bySeg.get(id)!.text, textEn: input.segmentsEn[id] });

  const steps: Step[] = [];
  steps.push({
    id: 'disclose',
    say: await say([{ text: P.disclose(input.patientFirstName, input.doctorName), textEn: EN.disclose(input.patientFirstName, input.doctorName) }]),
    on: { DEFAULT: content[0] ?? 'repeat' },
  });
  for (let i = 0; i < content.length; i++) {
    steps.push({ id: content[i]!, say: await say([contentLine(content[i]!)]), on: { DEFAULT: content[i + 1] ?? 'repeat' } });
  }
  steps.push({
    id: 'repeat',
    say: await say([line('repeatPrompt')]),
    gather: { kind: 'both', expect: 'REPEAT_OR_NEXT' },
    on: { REPEAT: content[0] ?? 'repeat', DEFAULT: target ? 'teachback' : 'optin' },
  });
  if (target) {
    const q: Line = { text: P.teachback(target.generic), textEn: EN.teachback(target.generic) };
    const tb = { itemId: target.id, description: target.description };
    steps.push({ id: 'teachback', say: await say([q]), gather: { kind: 'speech', expect: 'TEACHBACK' }, teachback: tb, on: { CORRECT: 'praise', DEFAULT: 'reexplain' } });
    const medId = `med_${target.id}`;
    steps.push({
      id: 'reexplain',
      say: await say([line('reexplain'), ...(bySeg.has(medId) ? [contentLine(medId)] : [])]),
      on: { DEFAULT: 'teachback2' },
    });
    steps.push({ id: 'teachback2', say: await say([q]), gather: { kind: 'speech', expect: 'TEACHBACK' }, teachback: tb, on: { CORRECT: 'praise', DEFAULT: 'teachback_flag' } });
    steps.push({ id: 'praise', say: await say([line('praise')]), on: { DEFAULT: 'optin' } });
    steps.push({ id: 'teachback_flag', say: await say([line('teachbackFlag')]), effect: 'TEACHBACK_FAILED', on: { DEFAULT: 'optin' } });
  }
  steps.push({ id: 'optin', say: await say([line('optin')]), gather: { kind: 'both', expect: 'YES_NO' }, on: { YES: 'optin_yes', DEFAULT: 'goodbye' } });
  steps.push({ id: 'optin_yes', say: await say([line('optinYes')]), effect: 'REMINDER_OPT_IN', on: { DEFAULT: 'goodbye' } });
  steps.push({ id: 'goodbye', say: await say([line('goodbye')]), end: true });
  steps.push({ id: 'stopped', say: await say([line('stopped')]), effect: 'STOP_CALLS', end: true });
  return steps;
}

export async function buildDoctorQuestionSteps(
  input: { language: string; patientFirstName: string; doctorName: string; question: string; questionEn?: string },
  speak: Speak,
): Promise<Step[]> {
  const L = input.language;
  const P = await callPhrases(L);
  const s = (text: string, textEn?: string) => seg(speak, L, { text, textEn });
  return [
    { id: 'disclose', say: [await s(P.disclose(input.patientFirstName, input.doctorName), EN.disclose(input.patientFirstName, input.doctorName))], on: { DEFAULT: 'question' } },
    {
      id: 'question',
      say: [await s(P.doctorQuestionIntro(input.doctorName), EN.doctorQuestionIntro(input.doctorName)), await s(input.question, input.questionEn), await s(P.answerPrompt, EN.answerPrompt)],
      gather: { kind: 'both', expect: 'FREE' },
      effect: 'SAVE_DOCTOR_ANSWER',
      on: { DEFAULT: 'thanks', UNCLEAR: 'question' },
    },
    { id: 'thanks', say: [await s(P.answerThanks, EN.answerThanks), await s(P.goodbye, EN.goodbye)], end: true },
    { id: 'stopped', say: [await s(P.stopped, EN.stopped)], effect: 'STOP_CALLS', end: true },
  ];
}

export async function buildAccessRequestSteps(
  input: { language: string; patientFirstName: string; doctorName: string },
  speak: Speak,
): Promise<Step[]> {
  const L = input.language;
  const P = await callPhrases(L);
  const s = (text: string, textEn?: string) => seg(speak, L, { text, textEn });
  return [
    { id: 'disclose', say: [await s(P.disclose(input.patientFirstName, input.doctorName), EN.disclose(input.patientFirstName, input.doctorName))], on: { DEFAULT: 'ask' } },
    { id: 'ask', say: [await s(P.accessAsk(input.doctorName), EN.accessAsk(input.doctorName))], gather: { kind: 'both', expect: 'YES_NO' }, on: { YES: 'allowed', NO: 'denied', DEFAULT: 'denied' } },
    { id: 'allowed', say: [await s(P.accessAllowed, EN.accessAllowed), await s(P.goodbye, EN.goodbye)], effect: 'ACCESS_ALLOW', end: true },
    { id: 'denied', say: [await s(P.accessDenied, EN.accessDenied)], effect: 'ACCESS_DENY', end: true },
    { id: 'stopped', say: [await s(P.stopped, EN.stopped)], effect: 'STOP_CALLS', end: true },
  ];
}

// ---------------------------------------------------------------------------
// Pure engine
// ---------------------------------------------------------------------------
export function stepIndex(steps: Step[], id: string): number {
  return steps.findIndex((s) => s.id === id);
}

export function nextStepId(step: Step, outcome: Outcome): string | null {
  return step.on?.[outcome] ?? step.on?.DEFAULT ?? null;
}

export type Turn = { stepIds: string[]; say: Seg[]; gatherStep: Step | null; endStep: Step | null };

/** From a turn-start step, follow say-only steps until one gathers input or ends the call. */
export function walk(steps: Step[], fromIndex: number): Turn {
  const turn: Turn = { stepIds: [], say: [], gatherStep: null, endStep: null };
  let i = fromIndex;
  for (let guard = 0; guard < steps.length + 1 && i >= 0 && i < steps.length; guard++) {
    const s = steps[i]!;
    turn.stepIds.push(s.id);
    turn.say.push(...s.say);
    if (s.gather) return { ...turn, gatherStep: s };
    if (s.end) return { ...turn, endStep: s };
    const next = nextStepId(s, 'DEFAULT');
    i = next ? stepIndex(steps, next) : -1;
  }
  return turn;
}

// ---------------------------------------------------------------------------
// Answer classification (keypad + keywords). Speech answers that need understanding (teach-back,
// free answers) are handled by the caller; this covers YES/NO/REPEAT/TAKEN/STOP.
// TODO: switch speech parsing to Dev's answer-parser agent once it exists.
// ---------------------------------------------------------------------------
const has = (text: string, words: string[]) => {
  const t = ` ${text.toLowerCase().replace(/[.,!?।]/g, ' ')} `;
  return words.some((w) => t.includes(` ${w} `) || (/[^\x00-\x7F]/.test(w) && t.includes(w)));
};
const STOP_WORDS = ['stop', 'stop calls', 'stop calling', 'band karo', 'bandh karo', 'बंद', 'बंद करो', 'ఆపండి', 'ఆపు', 'நிறுத்து', 'நிறுத்துங்கள்'];
const YES_WORDS = ['yes', 'yeah', 'yep', 'ok', 'okay', 'sure', 'haan', 'han', 'haa', 'ha', 'ji', 'हाँ', 'हां', 'जी', 'ठीक', 'అవును', 'సరే', 'ఔను', 'ஆம்', 'சரி'];
const NO_WORDS = ['no', 'nope', 'nah', 'not', 'nahi', 'nahin', "don't", 'नहीं', 'ना', 'లేదు', 'వద్దు', 'కాదు', 'இல்லை', 'வேண்டாம்'];
const REPEAT_WORDS = ['repeat', 'again', 'once more', 'dobara', 'phir se', 'दोबारा', 'फिर से', 'మళ్ళీ', 'మళ్లీ', 'மீண்டும்'];
const NEXT_WORDS = ['continue', 'next', 'go on', 'aage', 'आगे', 'కొనసాగించు', 'தொடர்'];
const TAKEN_WORDS = ['taken', 'took', 'have taken', 'le liya', 'le li', 'kha li', 'ले ली', 'ले लिया', 'खा ली', 'వేసుకున్నాను', 'తీసుకున్నాను', 'எடுத்துக்கொண்டேன்'];

export function classifyDigit(expect: Expect, digit: string): Outcome {
  if (expect === 'YES_NO' || expect === 'FREE') return digit === '1' ? 'YES' : digit === '2' ? 'NO' : 'UNCLEAR';
  if (expect === 'REPEAT_OR_NEXT') return digit === '1' ? 'REPEAT' : digit === '2' ? 'DEFAULT' : 'UNCLEAR';
  if (expect === 'TAKEN') return digit === '1' ? 'YES' : digit === '2' ? 'NO' : 'UNCLEAR';
  if (expect === 'FEELING') return ({ '1': 'BETTER', '2': 'SAME', '3': 'WORSE' } as Record<string, Outcome>)[digit] ?? 'UNCLEAR';
  return 'UNCLEAR'; // TEACHBACK needs the patient's own words
}

/** `texts`: the transcript in the patient's language and its English translation. */
export function classifySpeech(expect: Expect, texts: string[]): Outcome {
  const all = texts.filter(Boolean);
  if (all.some((t) => has(t, STOP_WORDS))) return 'STOP';
  if (expect === 'REPEAT_OR_NEXT') {
    if (all.some((t) => has(t, REPEAT_WORDS))) return 'REPEAT';
    if (all.some((t) => has(t, NEXT_WORDS) || has(t, NO_WORDS))) return 'DEFAULT';
    return 'UNCLEAR';
  }
  if (expect === 'TAKEN') {
    if (all.some((t) => has(t, TAKEN_WORDS) || has(t, YES_WORDS))) return 'YES';
    if (all.some((t) => has(t, NO_WORDS))) return 'NO';
    return 'UNCLEAR';
  }
  if (expect === 'YES_NO') {
    const no = all.some((t) => has(t, NO_WORDS));
    const yes = all.some((t) => has(t, YES_WORDS));
    if (no && !yes) return 'NO';
    if (yes && !no) return 'YES';
    return 'UNCLEAR';
  }
  return 'DEFAULT';
}

// ---------------------------------------------------------------------------
// DB: placing calls, turns, responses
// ---------------------------------------------------------------------------
export function readScript(call: Pick<CallLog, 'script'>): CallScriptDoc | null {
  const s = call.script as Partial<CallScriptDoc> | null;
  return s && Array.isArray(s.steps) && s.steps.length > 0 ? (s as CallScriptDoc) : null;
}
const json = (v: unknown) => v as Prisma.InputJsonValue;
// Also carries Garvit's CallResponse fields (result / kind / input; contracts/calls.ts on garvit/gov) so gov
// metrics (teach-back pass rate) can read the same entries.
type ResponseEntry = {
  stepId: string;
  outcome: Outcome;
  result: Outcome;
  kind?: 'speech' | 'dtmf';
  input?: string;
  digit?: string;
  transcript?: string;
  transcriptEn?: string;
  flag?: string;
  at: string;
};
const responsesOf = (call: Pick<CallLog, 'responses'>): ResponseEntry[] => (Array.isArray(call.responses) ? (call.responses as ResponseEntry[]) : []);

/** Ring the patient (simulator by default; real telephony in A8). */
export async function placeCall(callId: string): Promise<void> {
  const call = await prisma.callLog.findUniqueOrThrow({ where: { id: callId }, include: { patient: { select: { phone: true } } } });
  const script = readScript(call);
  if (!script) throw new Error(`Call ${callId} has no script`);
  await prisma.callLog.update({
    where: { id: callId },
    // A retry starts again from the disclosure (R14), e.g. after the patient hung up mid-call.
    data: { status: 'RINGING', stepIndex: 0, attempts: { increment: 1 }, script: json({ ...script, meta: { ...script.meta, lastPlacedAt: new Date().toISOString() } }) },
  });
  await providers.telephony().placeCall({ callId, patientId: call.patientId, to: call.patient.phone, language: call.language });
}

export type TurnView = {
  callId: string;
  type: string;
  status: string;
  language: string;
  say: Seg[];
  gather: { stepId: string; kind: 'speech' | 'dtmf' | 'both'; expect: Expect } | null;
  end: boolean;
};

function view(call: CallLog, script: CallScriptDoc, turn: Turn, prefix: Seg[] = []): TurnView {
  return {
    callId: call.id,
    type: call.type,
    status: call.status,
    language: call.language,
    say: [...prefix, ...turn.say],
    gather: turn.gatherStep?.gather ? { stepId: turn.gatherStep.id, ...turn.gatherStep.gather } : null,
    end: !!turn.endStep,
  };
}

/** Current turn (read-only). `answer`: mark a ringing call as answered. */
export async function getTurn(callId: string, opts: { answer?: boolean } = {}): Promise<TurnView | { error: 'NOT_FOUND' | 'ENDED' | 'NOT_READY' }> {
  let call = await prisma.callLog.findUnique({ where: { id: callId } });
  if (!call) return { error: 'NOT_FOUND' };
  const script = readScript(call);
  if (!script) return { error: 'NOT_READY' };
  if (['COMPLETED', 'FAILED'].includes(call.status)) return { error: 'ENDED' };
  if (opts.answer && call.status !== 'ANSWERED') {
    call = await prisma.callLog.update({ where: { id: callId }, data: { status: 'ANSWERED', startedAt: call.startedAt ?? new Date() } });
  }
  return view(call, script, walk(script.steps, call.stepIndex));
}

export async function declineCall(callId: string): Promise<void> {
  await prisma.callLog.updateMany({ where: { id: callId, status: { in: ['RINGING', 'QUEUED'] } }, data: { status: 'NO_ANSWER' } });
}

async function runEffect(call: CallLog, script: CallScriptDoc, step: Step, payload: { answer?: string; answerEn?: string }): Promise<string | undefined> {
  switch (step.effect) {
    case 'REMINDER_OPT_IN': {
      await recordConsent({ patientId: call.patientId, type: 'CALLS', granted: true, language: call.language, textVersion: 'v1', capturedVia: 'VOICE' });
      await auditLog(SYSTEM, 'call.reminders_opt_in', 'CallLog', call.id, { prescriptionId: script.meta.prescriptionId ?? null });
      if (script.meta.prescriptionId) {
        const { createPlanFromPrescription } = await import('./followup'); // A7 (lazy: followup imports calls)
        await createPlanFromPrescription(script.meta.prescriptionId);
      }
      return 'REMINDER_OPT_IN';
    }
    case 'REMINDER_TAKEN': {
      const reminderId = script.meta.reminderId as string | undefined;
      if (reminderId) await prisma.reminder.update({ where: { id: reminderId }, data: { status: 'TAKEN' } });
      return 'TAKEN';
    }
    case 'BOOK_APPOINTMENT': {
      // R7: worse / no improvement → a visit at the patient's last booth, next day 10:00 IST.
      const rx = script.meta.prescriptionId
        ? await prisma.prescription.findUnique({ where: { id: script.meta.prescriptionId }, select: { case: { select: { specialtyRequired: true } } } })
        : null;
      const lastSession = await prisma.boothSession.findFirst({ where: { patientId: call.patientId }, orderBy: { startedAt: 'desc' }, select: { boothId: true } });
      const { istDayStart, atIst } = await import('./followup');
      const appt = await prisma.appointment.create({
        data: {
          patientId: call.patientId,
          boothId: lastSession?.boothId ?? null,
          specialty: rx?.case.specialtyRequired ?? 'General Medicine',
          slotStart: atIst(istDayStart(new Date()), '10:00', 1),
          mode: 'BOOTH',
        },
      });
      await auditLog(SYSTEM, 'followup.appointment_booked', 'Appointment', appt.id, { callId: call.id, planId: script.meta.planId ?? null });
      return 'APPOINTMENT_BOOKED';
    }
    case 'DANGER_ALERT': {
      // R7: danger → 108 / hospital (spoken), plus an alert to the original doctor and a metrics flag.
      const rx = script.meta.prescriptionId
        ? await prisma.prescription.findUnique({
            where: { id: script.meta.prescriptionId },
            select: { doctorId: true, caseId: true, case: { select: { patient: { select: { name: true } } } } },
          })
        : null;
      if (rx) {
        await emitRealtime(ROOMS.doctor(rx.doctorId), 'followup:danger', {
          caseId: rx.caseId,
          prescriptionId: script.meta.prescriptionId,
          patientFirstName: rx.case.patient.name.split(/\s+/)[0],
          callId: call.id,
        });
      }
      await auditLog(SYSTEM, 'followup.danger', 'CallLog', call.id, { planId: script.meta.planId ?? null, patientId: call.patientId });
      return 'DANGER';
    }
    case 'HUMAN_CALLBACK':
      await auditLog(SYSTEM, 'followup.human_callback', 'CallLog', call.id, { planId: script.meta.planId ?? null, patientId: call.patientId });
      return 'HUMAN_CALLBACK';
    case 'TEACHBACK_FAILED':
      await auditLog(SYSTEM, 'call.teachback_failed', 'CallLog', call.id, { prescriptionId: script.meta.prescriptionId ?? null, patientId: call.patientId });
      return 'TEACHBACK_FAILED'; // counted on metrics; a human calls back
    case 'STOP_CALLS':
      await prisma.followUpPlan.updateMany({ where: { patientId: call.patientId, active: true }, data: { active: false } });
      await recordConsent({ patientId: call.patientId, type: 'CALLS', granted: false, language: call.language, textVersion: 'v1', capturedVia: 'VOICE' });
      return 'STOP_CALLS';
    case 'SAVE_DOCTOR_ANSWER': {
      const qaId = script.meta.qaId;
      if (!qaId || (!payload.answer && !payload.answerEn)) return undefined;
      const qa = await prisma.caseQA.update({
        where: { id: qaId },
        data: { answer: payload.answer ?? payload.answerEn ?? null, answerEn: payload.answerEn ?? payload.answer ?? null, answeredBy: 'PATIENT', answeredAt: new Date() },
        include: { case: { select: { assignedDoctorId: true } } },
      });
      if (qa.case.assignedDoctorId) {
        await emitRealtime(ROOMS.doctor(qa.case.assignedDoctorId), 'patient:answer', { qaId, answer: qa.answer ?? '', answerEn: qa.answerEn ?? '' });
      }
      return 'DOCTOR_ANSWER_SAVED';
    }
    case 'ACCESS_ALLOW':
    case 'ACCESS_DENY':
      await answerAccessRequest(call.id, call.patientId, step.effect === 'ACCESS_ALLOW');
      return step.effect;
    default:
      return undefined;
  }
}

export type RespondInput = {
  stepId: string;
  outcome: Outcome;
  digit?: string;
  transcript?: string;
  transcriptEn?: string;
};

/**
 * Apply the patient's answer to the gather step `stepId`, run side effects once, and return the next turn.
 * A stale stepId (double submit) returns the current turn unchanged.
 */
export async function respond(callId: string, input: RespondInput): Promise<TurnView | { error: 'NOT_FOUND' | 'ENDED' | 'NOT_READY' }> {
  const call = await prisma.callLog.findUnique({ where: { id: callId } });
  if (!call) return { error: 'NOT_FOUND' };
  const script = readScript(call);
  if (!script) return { error: 'NOT_READY' };
  if (['COMPLETED', 'FAILED'].includes(call.status)) return { error: 'ENDED' };
  const current = walk(script.steps, call.stepIndex);
  const gather = current.gatherStep;
  if (!gather || gather.id !== input.stepId) return view(call, script, current);

  const responses = responsesOf(call);
  const entry: ResponseEntry = {
    stepId: gather.id,
    outcome: input.outcome,
    result: input.outcome,
    ...(input.digit ? { kind: 'dtmf' as const, input: input.digit } : input.transcript ? { kind: 'speech' as const, input: input.transcriptEn || input.transcript } : {}),
    ...(input.digit ? { digit: input.digit } : {}),
    ...(input.transcript ? { transcript: input.transcript } : {}),
    ...(input.transcriptEn ? { transcriptEn: input.transcriptEn } : {}),
    at: new Date().toISOString(),
  };

  // Where next?
  let nextId: string | null;
  let prefix: Seg[] = [];
  if (input.outcome === 'STOP') nextId = 'stopped';
  else if (input.outcome === 'UNCLEAR' && !gather.on?.UNCLEAR && gather.gather?.expect !== 'TEACHBACK') {
    // Ask again (up to MAX_UNCLEAR_REPEATS), then take the default path.
    let streak = 0;
    for (let i = responses.length - 1; i >= 0 && responses[i]!.stepId === gather.id && responses[i]!.outcome === 'UNCLEAR'; i--) streak++;
    if (streak < MAX_UNCLEAR_REPEATS) {
      nextId = gather.id;
      const P = await callPhrases(script.language);
      prefix = [{ text: P.didntGetThat, ...(P !== EN ? { textEn: EN.didntGetThat } : {}), audioUrl: '' }];
    } else nextId = nextStepId(gather, 'DEFAULT');
  } else nextId = nextStepId(gather, input.outcome);

  // Side effect of the answered gather step (e.g. saving the doctor's answer).
  if (gather.effect && input.outcome !== 'STOP' && input.outcome !== 'UNCLEAR') {
    const flag = await runEffect(call, script, gather, { answer: input.transcript, answerEn: input.transcriptEn });
    if (flag) entry.flag = flag;
  }

  const nextIndex = nextId ? stepIndex(script.steps, nextId) : -1;
  const turn = nextIndex >= 0 ? walk(script.steps, nextIndex) : { stepIds: [], say: [], gatherStep: null, endStep: script.steps.find((s) => s.end) ?? null };
  // Effects of the say-only steps spoken in this new turn (opt-in, teach-back flag, stop…), once.
  const flags: string[] = [];
  for (const id of turn.stepIds) {
    const s = script.steps.find((x) => x.id === id)!;
    if (s.effect && !s.gather) {
      const f = await runEffect(call, script, s, {});
      if (f) flags.push(f);
    }
  }
  if (flags.length) entry.flag = [entry.flag, ...flags].filter(Boolean).join(',');

  // answerAccessRequest (G6) overwrites `responses` with its own record: keep ours and append theirs.
  const latest = await prisma.callLog.findUniqueOrThrow({ where: { id: callId } });
  const external = responsesOf(latest).filter((r) => !(r as Partial<ResponseEntry>).stepId);
  const ended = !!turn.endStep || nextIndex < 0;
  const updated = await prisma.callLog.update({
    where: { id: callId },
    data: {
      stepIndex: nextIndex >= 0 ? nextIndex : call.stepIndex,
      responses: json([...responses, entry, ...external]),
      ...(ended ? { status: 'COMPLETED', endedAt: latest.endedAt ?? new Date() } : { status: 'ANSWERED' }),
    },
  });
  return view(updated, script, turn, prefix);
}

// ---------------------------------------------------------------------------
// Starting calls
// ---------------------------------------------------------------------------
const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

export type StartResult = { callId: string } | { skipped: 'NO_PHONE' | 'NO_CONSENT' | 'NOT_SIGNED' | 'ALREADY_EXISTS' | 'NOT_FOUND' };

/**
 * After signing (R4): explanation call if the patient has a phone and CALLS consent. `segmentsEn` gives
 * English captions per segment id (the deterministic template), when available.
 */
export async function startRxExplainCall(prescriptionId: string, speak: Speak, segmentsEn: Record<string, string> = {}): Promise<StartResult> {
  const rx = await prisma.prescription.findUnique({
    where: { id: prescriptionId },
    include: { items: true, doctor: { select: { name: true } }, case: { select: { patient: { select: { id: true, name: true, phone: true } } } } },
  });
  if (!rx) return { skipped: 'NOT_FOUND' };
  if (rx.status !== 'SIGNED' || !rx.signedAt) return { skipped: 'NOT_SIGNED' };
  const patient = rx.case.patient;
  if (!patient.phone?.trim()) return { skipped: 'NO_PHONE' };
  if (!(await hasConsent({ patientId: patient.id }, 'CALLS'))) return { skipped: 'NO_CONSENT' };
  const existing = await prisma.callLog.findFirst({ where: { type: 'RX_EXPLAIN', relatedId: rx.id }, select: { id: true } });
  if (existing) return { skipped: 'ALREADY_EXISTS' };

  const src = (rx.callScript ?? {}) as { language?: string; segments?: { id: string; text: string }[] };
  const language = src.language ?? 'en-IN';
  const steps = await buildRxExplainSteps(
    {
      language,
      patientFirstName: firstName(patient.name),
      doctorName: rx.doctor.name,
      segments: src.segments ?? [],
      segmentsEn,
      items: rx.items.map((i) => ({
        id: i.id,
        generic: i.medicineGeneric,
        frequency: i.frequency,
        durationDays: i.durationDays,
        description: `${i.medicineGeneric}${i.strength ? ` ${i.strength}` : ''}: ${i.dose}, frequency ${i.frequency} (morning-afternoon-night), ${i.timing.replace('_', ' ').toLowerCase()}, for ${i.durationDays} days`,
      })),
    },
    speak,
  );
  const script: CallScriptDoc = { kind: 'RX_EXPLAIN', version: 1, language, steps, meta: { prescriptionId: rx.id } };
  const call = await prisma.callLog.create({
    data: { patientId: patient.id, type: 'RX_EXPLAIN', language, status: 'QUEUED', script: json(script), relatedId: rx.id },
  });
  await auditLog(SYSTEM, 'call.created', 'CallLog', call.id, { type: 'RX_EXPLAIN', prescriptionId: rx.id });
  await placeCall(call.id);
  return { callId: call.id };
}

/** Patient left the booth: put the doctor's question to them by phone (A3 → A6). */
export async function startDoctorQuestionCall(
  qaId: string,
  question: { text: string; language: string; textEn?: string },
  speak: Speak,
): Promise<StartResult> {
  const qa = await prisma.caseQA.findUnique({
    where: { id: qaId },
    include: { case: { select: { id: true, assignedDoctorId: true, assignedDoctor: { select: { name: true } }, patient: { select: { id: true, name: true, phone: true } } } } },
  });
  if (!qa) return { skipped: 'NOT_FOUND' };
  const patient = qa.case.patient;
  if (!patient.phone?.trim()) return { skipped: 'NO_PHONE' };
  if (!(await hasConsent({ patientId: patient.id }, 'CALLS'))) return { skipped: 'NO_CONSENT' };
  const steps = await buildDoctorQuestionSteps(
    { language: question.language, patientFirstName: firstName(patient.name), doctorName: qa.case.assignedDoctor?.name ?? 'your doctor', question: question.text, questionEn: question.textEn },
    speak,
  );
  const script: CallScriptDoc = { kind: 'DOCTOR_QUESTION', version: 1, language: question.language, steps, meta: { qaId, caseId: qa.case.id } };
  const call = await prisma.callLog.create({
    data: { patientId: patient.id, type: 'DOCTOR_QUESTION', language: question.language, status: 'QUEUED', script: json(script), relatedId: qaId },
  });
  await auditLog(SYSTEM, 'call.created', 'CallLog', call.id, { type: 'DOCTOR_QUESTION', qaId });
  await placeCall(call.id);
  return { callId: call.id };
}

/** G6's access request (a QUEUED CONSENT CallLog): add the spoken script and ring. Idempotent. */
export async function startAccessRequestCall(callId: string, speak: Speak): Promise<StartResult> {
  const call = await prisma.callLog.findUnique({ where: { id: callId }, include: { patient: { select: { name: true, phone: true } } } });
  if (!call) return { skipped: 'NOT_FOUND' };
  if (readScript(call)) return { skipped: 'ALREADY_EXISTS' };
  const req = call.script as Partial<AccessRequestScript> | null;
  if (call.type !== 'CONSENT' || req?.kind !== 'ACCESS_REQUEST') return { skipped: 'NOT_FOUND' };
  if (!call.patient.phone?.trim()) return { skipped: 'NO_PHONE' };
  const steps = await buildAccessRequestSteps({ language: call.language, patientFirstName: firstName(call.patient.name), doctorName: req.doctorName ?? 'your doctor' }, speak);
  const script: CallScriptDoc = {
    ...req,
    kind: 'ACCESS_REQUEST',
    version: 1,
    language: call.language,
    steps,
    meta: { caseId: req.caseId, doctorId: req.doctorId },
  };
  await prisma.callLog.update({ where: { id: callId }, data: { script: json(script) } });
  await placeCall(callId);
  return { callId };
}

/** Worker sweep (every minute): unanswered rings → NO_ANSWER; retry twice, 2 minutes apart. */
export async function sweepCalls(now: Date = new Date()): Promise<{ timedOut: string[]; retried: string[] }> {
  const out = { timedOut: [] as string[], retried: [] as string[] };
  const live = await prisma.callLog.findMany({ where: { status: { in: ['RINGING', 'NO_ANSWER'] } } });
  for (const call of live) {
    const script = readScript(call);
    if (!script) continue;
    const last = script.meta.lastPlacedAt ? new Date(script.meta.lastPlacedAt).getTime() : call.createdAt.getTime();
    if (call.status === 'RINGING' && now.getTime() - last >= RING_TIMEOUT_MS) {
      await prisma.callLog.update({ where: { id: call.id }, data: { status: 'NO_ANSWER' } });
      out.timedOut.push(call.id);
      call.status = 'NO_ANSWER';
    }
    // Reminder and check-in retries belong to the follow-up jobs (10 minutes apart, A7).
    if (call.status === 'NO_ANSWER' && (call.type === 'REMINDER' || call.type === 'CHECKIN')) continue;
    if (call.status === 'NO_ANSWER' && now.getTime() - last >= RETRY_AFTER_MS) {
      if (call.attempts < MAX_ATTEMPTS) {
        await placeCall(call.id);
        out.retried.push(call.id);
      } else {
        await prisma.callLog.update({ where: { id: call.id }, data: { status: 'FAILED', endedAt: now } });
        await auditLog(SYSTEM, 'call.failed_no_answer', 'CallLog', call.id, { type: call.type, attempts: call.attempts });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// File-cached TTS for call scripts built outside the web app (worker jobs).
// Same cache key and folder as apps/web/app/api/doctor/_lib/speech.ts (storage/tts/<hash>.<ext>).
// ---------------------------------------------------------------------------
const TTS_EXT: Record<string, string> = { 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/ogg': 'ogg', 'audio/webm': 'webm' };

export function fileSpeaker(storageRoot: string): Speak {
  return async (text, language) => {
    const ttsMode = process.env.TTS_PROVIDER || 'auto';
    const hash = createHash('sha256').update(`${ttsMode}|${language}|${text}`).digest('hex').slice(0, 32);
    for (const ext of new Set(Object.values(TTS_EXT))) {
      try {
        await stat(path.join(storageRoot, 'tts', `${hash}.${ext}`));
        return `/api/files/tts/${hash}.${ext}`;
      } catch {
        // not cached in this format
      }
    }
    try {
      const { audio, mimeType } = await providers.tts().tts(text, { language: language as 'hi-IN' });
      const file = `${hash}.${TTS_EXT[mimeType] ?? 'wav'}`;
      await mkdir(path.join(storageRoot, 'tts'), { recursive: true });
      await writeFile(path.join(storageRoot, 'tts', file), audio);
      return `/api/files/tts/${file}`;
    } catch (e) {
      // No key, or the voice service doesn't support this language yet → captions-only segment.
      if (!(e instanceof KeyNotSetError)) console.warn('[calls] TTS failed:', e instanceof Error ? e.message : e);
      return '';
    }
  };
}
