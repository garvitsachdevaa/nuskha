// Follow-up (Abhinav, A7): reminder plan, reminder calls, check-in calls and conservative escalation (R7).
// R7: no improvement / worse / danger sign → recommend a revisit or emergency care; never "no need to visit".
// Times are India Standard Time (UTC+05:30) regardless of the server's timezone.
import { prisma, type Prisma } from '@nuskha/db';
import { providers, KeyNotSetError, translateForPatient } from '@nuskha/providers';
import { evaluateRedFlags } from '@nuskha/clinical';
import { auditLog, SYSTEM } from './audit';
import { matchMedicine } from './prescribing';
import { callPhrases, fill, phrasesFor, placeCall, translateTemplates, type CallScriptDoc, type Speak, type Step, type Seg } from './calls';

const IST_OFFSET_MIN = 330;
export const SLOTS = [
  { key: 'M', time: '08:00' },
  { key: 'A', time: '14:00' },
  { key: 'N', time: '20:00' },
] as const;
export const CHECKIN_TIME = '10:00';
export const REMINDER_RETRY_MS = 10 * 60_000;
export const REMINDER_MAX_ATTEMPTS = 2;
export const missedDoseAlertN = () => Number(process.env.MISSED_DOSE_ALERT_N) || 3;

// ---------------------------------------------------------------------------
// IST helpers
// ---------------------------------------------------------------------------
/** Midnight IST (as a UTC Date) of the IST calendar day containing `d`. */
export function istDayStart(d: Date): Date {
  const shifted = new Date(d.getTime() + IST_OFFSET_MIN * 60_000);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - IST_OFFSET_MIN * 60_000);
}
/** `HH:MM` IST on the day starting at `dayStart` (+ `addDays`). */
export function atIst(dayStart: Date, hhmm: string, addDays = 0): Date {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(dayStart.getTime() + addDays * 86_400_000 + ((h ?? 0) * 60 + (m ?? 0)) * 60_000);
}
/** Minutes since IST midnight. */
export function istMinutes(d: Date): number {
  return Math.round((d.getTime() - istDayStart(d).getTime()) / 60_000);
}
const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
/** Quiet hours may wrap midnight (default 21:30–07:00). */
export function inQuietHours(d: Date, quietStart: string, quietEnd: string): boolean {
  const t = istMinutes(d);
  const s = toMin(quietStart);
  const e = toMin(quietEnd);
  return s <= e ? t >= s && t < e : t >= s || t < e;
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------
export type PlanItem = { generic: string; frequency: string; durationDays: number; timing: string };

/** Pure: one reminder per slot per day, listing every medicine due in that slot (fewer calls). */
export function planReminders(items: PlanItem[], start: Date): { dueAt: Date; medicineName: string }[] {
  const day0 = istDayStart(start);
  const longest = Math.max(0, ...items.map((i) => i.durationDays));
  const out: { dueAt: Date; medicineName: string }[] = [];
  for (let d = 0; d < longest; d++) {
    SLOTS.forEach((slot, si) => {
      const due = items.filter((i) => d < i.durationDays && i.frequency.split('-')[si] === '1').map((i) => i.generic);
      const dueAt = atIst(day0, slot.time, d);
      if (due.length && dueAt.getTime() > start.getTime()) out.push({ dueAt, medicineName: [...new Set(due)].join(', ') });
    });
  }
  return out;
}

export function checkinDaysFor(followUpDays: number | null): number[] {
  return [...new Set([3, 7, ...(followUpDays && followUpDays > 0 ? [followUpDays] : [])])].sort((a, b) => a - b);
}

/** Opt-in "yes" on the explanation call → reminders + check-ins. Idempotent per prescription. */
export async function createPlanFromPrescription(prescriptionId: string, now: Date = new Date()) {
  const existing = await prisma.followUpPlan.findFirst({ where: { prescriptionId } });
  if (existing) {
    if (!existing.active || !existing.optedIn) {
      return prisma.followUpPlan.update({ where: { id: existing.id }, data: { active: true, optedIn: true } });
    }
    return existing;
  }
  const rx = await prisma.prescription.findUniqueOrThrow({
    where: { id: prescriptionId },
    include: { items: true, case: { select: { patientId: true } } },
  });
  if (rx.status !== 'SIGNED') throw new Error('Follow-up plans are only made from signed prescriptions (R4)');
  const reminders = planReminders(
    rx.items.map((i) => ({ generic: i.medicineGeneric, frequency: i.frequency, durationDays: i.durationDays, timing: i.timing })),
    now,
  );
  const plan = await prisma.followUpPlan.create({
    data: {
      patientId: rx.case.patientId,
      prescriptionId,
      optedIn: true,
      active: true,
      checkinDays: checkinDaysFor(rx.followUpDays),
      createdAt: now,
      reminders: { create: reminders.map((r) => ({ dueAt: r.dueAt, medicineName: r.medicineName })) },
    },
  });
  await auditLog(SYSTEM, 'followup.plan_created', 'FollowUpPlan', plan.id, { prescriptionId, reminders: reminders.length, checkinDays: plan.checkinDays });
  return plan;
}

// ---------------------------------------------------------------------------
// Phrases (DEMO wording; native-speaker review in A9)
// ---------------------------------------------------------------------------
type FPhrases = {
  shortDisclose: string;
  reminder: (name: string, meds: string, timing: string) => string;
  timing: Record<'BEFORE_FOOD' | 'AFTER_FOOD' | 'ANY', string>;
  timingInline: Record<'BEFORE_FOOD' | 'AFTER_FOOD' | 'ANY', string>;
  takenPrompt: string;
  takenThanks: string;
  notTaken: string;
  howFeeling: string;
  missedNote: string;
  better: string;
  revisit: string;
  booked: (booth: string) => string;
  revisitSoon: string;
  danger: string;
  callback: string;
};
// English follow-up phrases as templates ({name}, {meds}, {timing}, {booth}): source for languages without a
// reviewed table (machine-translated at runtime) and for English itself.
export const EN_FOLLOWUP_TEMPLATES = {
  shortDisclose: "This is Nuskha's automated assistant.",
  reminder: "{name} ji, it's time for your medicines: {meds}. {timing}",
  timing_BEFORE_FOOD: 'Take them before food.',
  timing_AFTER_FOOD: 'Take them after food.',
  timing_ANY: '',
  timingInline_BEFORE_FOOD: 'before food',
  timingInline_AFTER_FOOD: 'after food',
  timingInline_ANY: '',
  takenPrompt: "Say 'taken' or press 1 after you take them. Press 2 if you cannot take them now.",
  takenThanks: 'Thank you. Keep it up.',
  notTaken: 'Okay. Please take them as soon as you can.',
  howFeeling: 'How are you feeling compared to before: better, the same, or worse? Press 1 for better, 2 for the same, 3 for worse.',
  missedNote: 'We noticed some medicine doses were missed. Please try to take every dose.',
  better: 'Good. Please complete all your medicines.',
  revisit: 'Please visit the health centre or see the doctor again. Press 1 to book a visit.',
  booked: 'Your visit is booked for tomorrow at 10 AM at {booth}.',
  revisitSoon: 'Please visit the health centre soon. If you feel worse, call 108.',
  danger: 'This needs urgent care. Please call 108 now or go to the nearest hospital.',
  callback: 'Thank you. A health worker will call you back.',
};

function fpFromTemplates(t: typeof EN_FOLLOWUP_TEMPLATES): FPhrases {
  return {
    shortDisclose: t.shortDisclose,
    reminder: (name, meds, timing) => fill(t.reminder, { name, meds, timing }).trim(),
    timing: { BEFORE_FOOD: t.timing_BEFORE_FOOD, AFTER_FOOD: t.timing_AFTER_FOOD, ANY: t.timing_ANY },
    timingInline: { BEFORE_FOOD: t.timingInline_BEFORE_FOOD, AFTER_FOOD: t.timingInline_AFTER_FOOD, ANY: t.timingInline_ANY },
    takenPrompt: t.takenPrompt,
    takenThanks: t.takenThanks,
    notTaken: t.notTaken,
    howFeeling: t.howFeeling,
    missedNote: t.missedNote,
    better: t.better,
    revisit: t.revisit,
    booked: (booth) => fill(t.booked, { booth }),
    revisitSoon: t.revisitSoon,
    danger: t.danger,
    callback: t.callback,
  };
}

const F: Record<string, FPhrases> = {
  'en-IN': fpFromTemplates(EN_FOLLOWUP_TEMPLATES),
  'hi-IN': {
    shortDisclose: 'यह नुस्खा का स्वचालित सहायक है।',
    reminder: (n, m, t) => `${n} जी, दवा का समय हो गया है: ${m}। ${t}`.trim(),
    timing: { BEFORE_FOOD: 'खाने से पहले लें।', AFTER_FOOD: 'खाने के बाद लें।', ANY: '' },
    timingInline: { BEFORE_FOOD: 'खाने से पहले', AFTER_FOOD: 'खाने के बाद', ANY: '' },
    takenPrompt: "दवा लेने के बाद 'ले ली' बोलें या 1 दबाएँ। अभी नहीं ले सकते तो 2 दबाएँ।",
    takenThanks: 'धन्यवाद। ऐसे ही जारी रखें।',
    notTaken: 'ठीक है। जितनी जल्दी हो सके दवा ले लें।',
    howFeeling: 'पहले के मुकाबले अब आप कैसा महसूस कर रहे हैं: बेहतर, वैसा ही, या ज़्यादा खराब? बेहतर के लिए 1, वैसा ही के लिए 2, खराब के लिए 3 दबाएँ।',
    missedNote: 'हमने देखा कि दवा की कुछ खुराक छूट गईं। कृपया हर खुराक लेने की कोशिश करें।',
    better: 'अच्छा है। कृपया अपनी सारी दवाइयाँ पूरी करें।',
    revisit: 'कृपया स्वास्थ्य केंद्र जाएँ या डॉक्टर को फिर से दिखाएँ। विज़िट बुक करने के लिए 1 दबाएँ।',
    booked: (b) => `आपकी विज़िट कल सुबह 10 बजे ${b} में बुक हो गई है।`,
    revisitSoon: 'कृपया जल्दी स्वास्थ्य केंद्र जाएँ। तबीयत ज़्यादा बिगड़े तो 108 पर कॉल करें।',
    danger: 'इसके लिए तुरंत इलाज ज़रूरी है। कृपया अभी 108 पर कॉल करें या नज़दीकी अस्पताल जाएँ।',
    callback: 'धन्यवाद। एक स्वास्थ्य कार्यकर्ता आपको वापस कॉल करेंगे।',
  },
  'te-IN': {
    shortDisclose: 'ఇది నుస్ఖా ఆటోమేటెడ్ అసిస్టెంట్.',
    reminder: (n, m, t) => `${n} గారు, మందుల సమయం అయింది: ${m}. ${t}`.trim(),
    timing: { BEFORE_FOOD: 'భోజనానికి ముందు వేసుకోండి.', AFTER_FOOD: 'భోజనం తర్వాత వేసుకోండి.', ANY: '' },
    timingInline: { BEFORE_FOOD: 'భోజనానికి ముందు', AFTER_FOOD: 'భోజనం తర్వాత', ANY: '' },
    takenPrompt: "వేసుకున్న తర్వాత 'వేసుకున్నాను' అని చెప్పండి లేదా 1 నొక్కండి. ఇప్పుడు వేసుకోలేకపోతే 2 నొక్కండి.",
    takenThanks: 'ధన్యవాదాలు. ఇలాగే కొనసాగించండి.',
    notTaken: 'సరే. వీలైనంత త్వరగా వేసుకోండి.',
    howFeeling: 'ముందుతో పోలిస్తే ఇప్పుడు మీకు ఎలా ఉంది: మెరుగ్గా, అలాగే, లేదా ఇంకా ఎక్కువగా? మెరుగ్గా ఉంటే 1, అలాగే ఉంటే 2, ఎక్కువైతే 3 నొక్కండి.',
    missedNote: 'కొన్ని మందుల డోసులు మిస్ అయినట్లు గమనించాము. దయచేసి ప్రతి డోసు వేసుకోండి.',
    better: 'మంచిది. దయచేసి మీ మందులన్నీ పూర్తిగా వేసుకోండి.',
    revisit: 'దయచేసి ఆరోగ్య కేంద్రానికి వెళ్ళండి లేదా డాక్టర్‌ను మళ్ళీ చూపించుకోండి. విజిట్ బుక్ చేయడానికి 1 నొక్కండి.',
    booked: (b) => `మీ విజిట్ రేపు ఉదయం 10 గంటలకు ${b} లో బుక్ అయింది.`,
    revisitSoon: 'దయచేసి త్వరలో ఆరోగ్య కేంద్రానికి వెళ్ళండి. ఆరోగ్యం ఇంకా బాగోలేకపోతే 108 కి కాల్ చేయండి.',
    danger: 'దీనికి వెంటనే చికిత్స అవసరం. దయచేసి ఇప్పుడే 108 కి కాల్ చేయండి లేదా దగ్గరలోని ఆసుపత్రికి వెళ్ళండి.',
    callback: 'ధన్యవాదాలు. ఒక ఆరోగ్య కార్యకర్త మీకు తిరిగి కాల్ చేస్తారు.',
  },
  'ta-IN': {
    shortDisclose: 'இது நுஸ்கா தானியங்கி உதவியாளர்.',
    reminder: (n, m, t) => `${n}, மருந்து நேரம் ஆகிவிட்டது: ${m}. ${t}`.trim(),
    timing: { BEFORE_FOOD: 'சாப்பாட்டுக்கு முன் எடுத்துக்கொள்ளுங்கள்.', AFTER_FOOD: 'சாப்பாட்டுக்குப் பின் எடுத்துக்கொள்ளுங்கள்.', ANY: '' },
    timingInline: { BEFORE_FOOD: 'சாப்பாட்டுக்கு முன்', AFTER_FOOD: 'சாப்பாட்டுக்குப் பின்', ANY: '' },
    takenPrompt: "எடுத்த பிறகு 'எடுத்துக்கொண்டேன்' என்று சொல்லுங்கள் அல்லது 1 அழுத்துங்கள். இப்போது முடியாவிட்டால் 2 அழுத்துங்கள்.",
    takenThanks: 'நன்றி. இப்படியே தொடருங்கள்.',
    notTaken: 'சரி. முடிந்தவரை சீக்கிரம் எடுத்துக்கொள்ளுங்கள்.',
    howFeeling: 'முன்பை விட இப்போது எப்படி உணர்கிறீர்கள்: நன்றாக, அப்படியே, அல்லது மோசமாக? நன்றாக இருந்தால் 1, அப்படியே என்றால் 2, மோசமாக இருந்தால் 3 அழுத்துங்கள்.',
    missedNote: 'சில மருந்து அளவுகள் தவறியதைக் கவனித்தோம். தயவுசெய்து ஒவ்வொரு அளவையும் எடுத்துக்கொள்ளுங்கள்.',
    better: 'நல்லது. தயவுசெய்து உங்கள் எல்லா மருந்துகளையும் முழுமையாக எடுத்துக்கொள்ளுங்கள்.',
    revisit: 'தயவுசெய்து சுகாதார நிலையத்துக்குச் செல்லுங்கள் அல்லது மருத்துவரை மீண்டும் பாருங்கள். வருகையைப் பதிவு செய்ய 1 அழுத்துங்கள்.',
    booked: (b) => `உங்கள் வருகை நாளை காலை 10 மணிக்கு ${b} இல் பதிவு செய்யப்பட்டது.`,
    revisitSoon: 'தயவுசெய்து விரைவில் சுகாதார நிலையத்துக்குச் செல்லுங்கள். மோசமானால் 108 ஐ அழையுங்கள்.',
    danger: 'இதற்கு உடனடி சிகிச்சை தேவை. தயவுசெய்து இப்போதே 108 ஐ அழையுங்கள் அல்லது அருகிலுள்ள மருத்துவமனைக்குச் செல்லுங்கள்.',
    callback: 'நன்றி. ஒரு சுகாதாரப் பணியாளர் உங்களைத் திரும்ப அழைப்பார்.',
  },
};
export const FOLLOWUP_PHRASES = F;
const EN = F['en-IN']!;

/** Follow-up phrases for any language: reviewed table, else machine-translated English templates, else English. */
export async function followupPhrases(lang: string): Promise<FPhrases> {
  const reviewed = F[lang];
  if (reviewed) return reviewed;
  return fpFromTemplates((await translateTemplates(EN_FOLLOWUP_TEMPLATES, lang, 'followup')).templates);
}

// ---------------------------------------------------------------------------
// Danger check (R2/R7): my multilingual keyword screen UNION Dev's red-flag engine (packages/clinical).
// Any hit from either → DANGER; the union never reports fewer flags than either alone.
// ---------------------------------------------------------------------------
const DANGER_WORDS = [
  'chest pain', 'pain in chest', 'breathless', "can't breathe", 'cannot breathe', 'difficulty breathing', 'short of breath',
  'unconscious', 'fainted', 'fainting', 'passed out', 'seizure', 'fits', 'convulsion', 'confused', 'confusion',
  'vomiting blood', 'blood in vomit', 'black stool', 'bleeding', 'severe pain', 'unbearable', 'swelling of face', 'swollen lips',
  'very weak', 'cannot stand', 'not able to drink', 'no urine', 'arm pain', 'jaw pain', 'sweating',
  'सीने में दर्द', 'छाती में दर्द', 'सांस', 'साँस', 'बेहोश', 'खून', 'दौरा',
  'ఛాతీ నొప్పి', 'ఊపిరి', 'స్పృహ', 'రక్తం', 'మూర్ఛ',
  'நெஞ்சு வலி', 'மூச்சு', 'மயக்கம்', 'இரத்தம்',
];
const NEGATION = /\b(no|not|without|never|nahi|nahin)\b(\W+\w+){0,2}\W*$/i;

export function dangerSigns(texts: string[]): string[] {
  const hits: string[] = [];
  for (const raw of texts.filter(Boolean)) {
    const t = raw.toLowerCase();
    for (const w of DANGER_WORDS) {
      const i = t.indexOf(w);
      if (i >= 0 && !NEGATION.test(t.slice(Math.max(0, i - 30), i))) hits.push(w);
    }
  }
  return [...new Set(hits)];
}

/** All danger signals in a check-in answer: my keyword hits + Dev's red-flag rule labels (English text). */
export function checkinDangers(transcript: string, transcriptEn: string): string[] {
  const rules = transcriptEn ? evaluateRedFlags(transcriptEn).map((f) => `${f.ruleId}: ${f.label}`) : [];
  return [...new Set([...dangerSigns([transcript, transcriptEn]), ...rules])];
}

// ---------------------------------------------------------------------------
// Script builders
// ---------------------------------------------------------------------------
const mk = async (speak: Speak, lang: string, text: string, textEn?: string): Promise<Seg> => ({
  text,
  ...(textEn && textEn !== text ? { textEn } : {}),
  audioUrl: await speak(text, lang),
});

type Timing = 'BEFORE_FOOD' | 'AFTER_FOOD' | 'ANY';
const asTiming = (t: string): Timing => (t === 'BEFORE_FOOD' || t === 'AFTER_FOOD' ? t : 'ANY');

export async function buildReminderSteps(
  input: {
    language: string;
    patientFirstName: string;
    /** purpose: in the call language; purposeEn: English (captions). */
    medicines: { generic: string; purpose: string | null; purposeEn?: string | null; timing: string }[];
  },
  speak: Speak,
): Promise<Step[]> {
  const L = input.language;
  const P = await followupPhrases(L);
  const C = await callPhrases(L);
  const timings = new Set(input.medicines.map((m) => asTiming(m.timing)));
  const same = timings.size === 1 ? [...timings][0]! : null;
  const meds = (ph: FPhrases) =>
    input.medicines
      .map((m) => {
        const purpose = ph === EN ? (m.purposeEn ?? m.purpose) : m.purpose;
        const extra = [purpose, same ? '' : ph.timingInline[asTiming(m.timing)]].filter(Boolean).join(', ');
        return extra ? `${m.generic} (${extra})` : m.generic;
      })
      .join(', ');
  const line = (ph: FPhrases) => ph.reminder(input.patientFirstName, meds(ph), same ? ph.timing[same] : '');
  return [
    { id: 'disclose', say: [await mk(speak, L, P.shortDisclose, EN.shortDisclose)], on: { DEFAULT: 'remind' } },
    {
      id: 'remind',
      say: [await mk(speak, L, line(P), line(EN)), await mk(speak, L, P.takenPrompt, EN.takenPrompt)],
      gather: { kind: 'both', expect: 'TAKEN' },
      on: { YES: 'taken', NO: 'not_taken', DEFAULT: 'not_taken' },
    },
    { id: 'taken', say: [await mk(speak, L, P.takenThanks, EN.takenThanks)], effect: 'REMINDER_TAKEN', end: true },
    { id: 'not_taken', say: [await mk(speak, L, P.notTaken, EN.notTaken)], end: true },
    { id: 'stopped', say: [await mk(speak, L, C.stopped, phrasesFor('en-IN').stopped)], effect: 'STOP_CALLS', end: true },
  ];
}

export async function buildCheckinSteps(
  input: { language: string; patientFirstName: string; doctorName: string; boothName: string; missedDoses: boolean },
  speak: Speak,
): Promise<Step[]> {
  const L = input.language;
  const P = await followupPhrases(L);
  const C = await callPhrases(L);
  const CE = phrasesFor('en-IN');
  const s = (text: string, textEn?: string) => mk(speak, L, text, textEn);
  const askOn = { BETTER: 'better', SAME: 'revisit', WORSE: 'revisit', DANGER: 'danger' } as const;
  return [
    {
      id: 'disclose',
      say: [await s(C.disclose(input.patientFirstName, input.doctorName), CE.disclose(input.patientFirstName, input.doctorName)), ...(input.missedDoses ? [await s(P.missedNote, EN.missedNote)] : [])],
      on: { DEFAULT: 'feeling' },
    },
    // R7: SAME is treated as "no improvement" (check-ins start on day 3) → revisit; never "no need to visit".
    { id: 'feeling', say: [await s(P.howFeeling, EN.howFeeling)], gather: { kind: 'both', expect: 'FEELING' }, on: { ...askOn, UNCLEAR: 'feeling_again', DEFAULT: 'feeling_again' } },
    { id: 'feeling_again', say: [await s(C.didntGetThat, CE.didntGetThat), await s(P.howFeeling, EN.howFeeling)], gather: { kind: 'both', expect: 'FEELING' }, on: { ...askOn, UNCLEAR: 'callback_flag', DEFAULT: 'callback_flag' } },
    { id: 'better', say: [await s(P.better, EN.better), await s(C.goodbye, CE.goodbye)], end: true },
    { id: 'revisit', say: [await s(P.revisit, EN.revisit)], gather: { kind: 'both', expect: 'YES_NO' }, on: { YES: 'booked', DEFAULT: 'revisit_soon' } },
    { id: 'booked', say: [await s(P.booked(input.boothName), EN.booked(input.boothName)), await s(C.goodbye, CE.goodbye)], effect: 'BOOK_APPOINTMENT', end: true },
    { id: 'revisit_soon', say: [await s(P.revisitSoon, EN.revisitSoon), await s(C.goodbye, CE.goodbye)], end: true },
    { id: 'danger', say: [await s(P.danger, EN.danger)], effect: 'DANGER_ALERT', end: true },
    { id: 'callback_flag', say: [await s(P.callback, EN.callback)], effect: 'HUMAN_CALLBACK', end: true },
    { id: 'stopped', say: [await s(C.stopped, CE.stopped)], effect: 'STOP_CALLS', end: true },
  ];
}

// ---------------------------------------------------------------------------
// Firing calls
// ---------------------------------------------------------------------------
const json = (v: unknown) => v as Prisma.InputJsonValue;
const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;

async function scriptLanguage(prescriptionId: string, fallback: string): Promise<string> {
  const rx = await prisma.prescription.findUnique({ where: { id: prescriptionId }, select: { callScript: true } });
  const s = (rx?.callScript ?? {}) as { language?: string; translationAvailable?: boolean };
  // Calls follow the signed explanation's language (English if translation was unavailable at signing).
  return s.translationAvailable === false ? 'en-IN' : (s.language ?? fallback);
}

async function translatePurpose(text: string, to: string): Promise<string> {
  if (to === 'en-IN' || !text) return text;
  try {
    return await translateForPatient(text, { to: to as 'hi-IN', context: { kind: 'call' } });
  } catch (e) {
    if (e instanceof KeyNotSetError) return text;
    throw e;
  }
}

/** Ring a reminder now (worker when due, or the demo fast-forward). */
export async function fireReminder(reminderId: string, speak: Speak): Promise<{ callId: string } | { skipped: string }> {
  const r = await prisma.reminder.findUnique({
    where: { id: reminderId },
    include: {
      plan: {
        include: {
          patient: { select: { id: true, name: true, phone: true, preferredLanguage: true } },
          prescription: { select: { id: true, items: true } },
        },
      },
    },
  });
  if (!r) return { skipped: 'NOT_FOUND' };
  if (!r.plan.active) return { skipped: 'PLAN_INACTIVE' };
  if (!['PENDING'].includes(r.status)) return { skipped: `STATUS_${r.status}` };
  if (!r.plan.patient.phone?.trim()) return { skipped: 'NO_PHONE' };

  const language = await scriptLanguage(r.plan.prescription.id, r.plan.patient.preferredLanguage);
  const names = r.medicineName.split(',').map((s) => s.trim()).filter(Boolean);
  const medicines = await Promise.all(
    names.map(async (generic) => {
      const item = r.plan.prescription.items.find((i) => i.medicineGeneric === generic);
      const purposeEn = matchMedicine(generic)?.medicine.purposeEn ?? null;
      return { generic, purpose: purposeEn ? await translatePurpose(purposeEn, language) : null, purposeEn, timing: item?.timing ?? 'ANY' };
    }),
  );
  const steps = await buildReminderSteps({ language, patientFirstName: firstName(r.plan.patient.name), medicines }, speak);
  const script: CallScriptDoc = { kind: 'REMINDER', version: 1, language, steps, meta: { reminderId: r.id, planId: r.planId, prescriptionId: r.plan.prescription.id } };
  const call = await prisma.callLog.create({
    data: { patientId: r.plan.patient.id, type: 'REMINDER', language, status: 'QUEUED', script: json(script), relatedId: r.id },
  });
  await prisma.reminder.update({ where: { id: r.id }, data: { status: 'CALLING', callId: call.id, attempts: { increment: 1 } } });
  await placeCall(call.id);
  return { callId: call.id };
}

export async function missedCount(planId: string): Promise<number> {
  return prisma.reminder.count({ where: { planId, status: 'MISSED' } });
}

/** Ring a check-in now for plan day `day` (idempotent per plan + day). */
export async function fireCheckin(planId: string, day: number, speak: Speak): Promise<{ callId: string } | { skipped: string }> {
  const plan = await prisma.followUpPlan.findUnique({
    where: { id: planId },
    include: {
      patient: { select: { id: true, name: true, phone: true, preferredLanguage: true } },
      prescription: { select: { id: true, doctor: { select: { name: true } }, case: { select: { session: { select: { booth: { select: { name: true } } } } } } } },
    },
  });
  if (!plan) return { skipped: 'NOT_FOUND' };
  if (!plan.active) return { skipped: 'PLAN_INACTIVE' };
  if (!plan.patient.phone?.trim()) return { skipped: 'NO_PHONE' };
  const relatedId = `${planId}:d${day}`;
  if (await prisma.callLog.findFirst({ where: { type: 'CHECKIN', relatedId }, select: { id: true } })) return { skipped: 'ALREADY_DONE' };

  const language = await scriptLanguage(plan.prescription.id, plan.patient.preferredLanguage);
  const missed = (await missedCount(planId)) >= missedDoseAlertN();
  const steps = await buildCheckinSteps(
    {
      language,
      patientFirstName: firstName(plan.patient.name),
      doctorName: plan.prescription.doctor.name,
      boothName: plan.prescription.case.session.booth.name,
      missedDoses: missed,
    },
    speak,
  );
  const script: CallScriptDoc = { kind: 'CHECKIN', version: 1, language, steps, meta: { planId, day, prescriptionId: plan.prescription.id } };
  const call = await prisma.callLog.create({
    data: { patientId: plan.patient.id, type: 'CHECKIN', language, status: 'QUEUED', script: json(script), relatedId },
  });
  await placeCall(call.id);
  return { callId: call.id };
}

// ---------------------------------------------------------------------------
// Worker sweeps
// ---------------------------------------------------------------------------
/** Every minute: ring due reminders, then settle reminders whose call has finished. */
export async function reminderSweep(speak: Speak, now: Date = new Date()) {
  const out = { fired: [] as string[], taken: [] as string[], retried: [] as string[], missed: [] as string[] };

  // 1. Settle CALLING reminders whose call is over without "taken".
  const calling = await prisma.reminder.findMany({ where: { status: 'CALLING' }, include: { plan: true } });
  for (const r of calling) {
    const call = r.callId ? await prisma.callLog.findUnique({ where: { id: r.callId }, select: { status: true } }) : null;
    if (!call || ['QUEUED', 'RINGING', 'ANSWERED'].includes(call.status)) continue; // still in progress
    const retryAt = new Date(now.getTime() + REMINDER_RETRY_MS);
    const canRetry = r.attempts < REMINDER_MAX_ATTEMPTS && r.plan.active && !inQuietHours(retryAt, r.plan.quietStart, r.plan.quietEnd);
    if (canRetry) {
      await prisma.reminder.update({ where: { id: r.id }, data: { status: 'PENDING', dueAt: retryAt } });
      out.retried.push(r.id);
    } else {
      await prisma.reminder.update({ where: { id: r.id }, data: { status: 'MISSED' } });
      out.missed.push(r.id);
      const n = await missedCount(r.planId);
      if (n === missedDoseAlertN()) {
        // Flag once: the next check-in mentions it; metrics count this audit row.
        await auditLog(SYSTEM, 'followup.missed_doses_alert', 'FollowUpPlan', r.planId, { missed: n, patientId: r.plan.patientId });
      }
    }
  }

  // 2. Ring due reminders. The slot time itself is the patient's choice; only retries respect quiet hours (above).
  const due = await prisma.reminder.findMany({
    where: { status: 'PENDING', dueAt: { lte: now }, plan: { active: true } },
    orderBy: { dueAt: 'asc' },
    take: 50,
  });
  for (const r of due) {
    const res = await fireReminder(r.id, speak);
    if ('callId' in res) out.fired.push(r.id);
  }
  return out;
}

/** Every minute: check-in calls from 10:00 IST on check-in days (catch-up until quiet hours). */
export async function checkinSweep(speak: Speak, now: Date = new Date()) {
  const fired: string[] = [];
  const plans = await prisma.followUpPlan.findMany({ where: { active: true, optedIn: true } });
  for (const p of plans) {
    const start = istDayStart(p.createdAt);
    for (const day of p.checkinDays) {
      const at = atIst(start, CHECKIN_TIME, day);
      if (now < at || istDayStart(now).getTime() !== istDayStart(at).getTime()) continue;
      if (inQuietHours(now, p.quietStart, p.quietEnd)) continue;
      const r = await fireCheckin(p.id, day, speak);
      if ('callId' in r) fired.push(r.callId);
    }
  }
  return { fired };
}

/** Next check-in day not yet called (demo fast-forward). */
export async function nextCheckinDay(planId: string): Promise<number | null> {
  const plan = await prisma.followUpPlan.findUnique({ where: { id: planId } });
  if (!plan) return null;
  for (const d of plan.checkinDays) {
    if (!(await prisma.callLog.findFirst({ where: { type: 'CHECKIN', relatedId: `${planId}:d${d}` }, select: { id: true } }))) return d;
  }
  return null;
}
