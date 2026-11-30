// Demo world, seeded with the base data: five weeks of booth visits across five health centres, so
// every screen has data and every number agrees with the others.
//   - Each visit is a booth session → consents → case → signed prescription → explanation call, plus
//     one anonymised radar event at the same time and place (RADAR consent given, R13).
//   - Government numbers (consults per day, booths today, doctor queues and response times, teach-back,
//     reminders) are computed by the app from these rows; no totals are stored.
//   - Radar alerts are raised exactly when the app's own rule would have raised them (≥ RADAR_K_MIN cases
//     and ≥ RADAR_RATIO_THRESHOLD × the baseline of the 4 earlier windows). A self-check refuses to finish
//     if any area would raise a new alert by itself, so the worker never adds surprise alerts, and the live
//     demo's Kothapalli fever-with-rash stays at 5 this week vs 3 a week before (the next case alerts).
//   - Open cases are ones the doctor has already opened (IN_REVIEW / RX_DRAFTED): the SLA job only
//     reassigns unopened ones, so the queues stay put during a demo. Queues stay below maxQueue, so a
//     live booth case is still routed.
//   - Prescriptions follow config/prescribing_rules.json (R10): first async consults get LIST_O only;
//     long-term medicines (LIST_B) appear on follow-up visits.
//   - Shubham (9000000001) is left as a first-time patient for the live booth demo.
// Demo content only: names, numbers and medicines are illustrative, not clinical guidance.
import { randomUUID } from 'node:crypto';
import { prisma, type Prisma, type Sex } from './index';
import { isoWeek, radarWarmupOffsetsDays } from './radar-warmup';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const IST = 330 * MIN;

function envNum(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
/** Same settings and defaults as radarConfig() in packages/domain/src/radar.ts. */
const radarRule = () => ({
  windowMs: envNum('RADAR_WINDOW_DAYS', 7) * DAY,
  ratio: envNum('RADAR_RATIO_THRESHOLD', 2.0),
  kMin: envNum('RADAR_K_MIN', 5),
});
const slaMinutes = () => Number(process.env.SLA_MINUTES) || 15;

export type BoothKey = 'K' | 'J' | 'M' | 'S' | 'W';
export type BoothRef = { id: string; name: string; state: string; district: string; block: string | null; villageCode: string | null };
export type WorldInput = {
  booths: Record<BoothKey, BoothRef>;
  doctors: { rao: string; mehta: string; iyer: string; sharma: string; begum: string };
  operators: Record<BoothKey, string>;
  dsoUserId: string;
  lakshmiId: string;
  raviId: string;
};

// ---------------------------------------------------------------- helpers

/** Small deterministic random generator, so every reseed gives the same world. */
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const istDayStart = (t: number) => Math.floor((t + IST) / DAY) * DAY - IST;

/**
 * A moment `daysAgo` IST calendar days back (negative = ahead), at `hour` (IST). Today's moments are
 * spread between opening time and a few minutes ago, keeping their order, so they are always in the past.
 */
function dayAt(now: number, daysAgo: number, hour: number): Date {
  const start = istDayStart(now);
  if (daysAgo !== 0) return new Date(start - daysAgo * DAY + hour * HOUR); // past, or future (negative)
  const lo = Math.max(start + MIN, Math.min(start + 8 * HOUR, now - 60 * MIN));
  const hi = now - 3 * MIN;
  const f = Math.min(1, Math.max(0, (hour - 8) / 10));
  return new Date(lo + f * Math.max(0, hi - lo));
}

/** Same bands as ageBandOf() in packages/domain/src/radar.ts. */
function ageBand(age: number): string {
  if (age < 5) return '0-4';
  if (age < 15) return '5-14';
  if (age < 30) return '15-29';
  if (age < 45) return '30-44';
  if (age < 60) return '45-59';
  return '60+';
}

const areaOf = (b: BoothRef) => b.block ?? b.district;

/** °C (stored) → °F (shown), as in @nuskha/clinical/temperature (the db package doesn't depend on it). */
const cToF = (c: number) => Math.round((c * 9 / 5 + 32) * 10) / 10;

// ---------------------------------------------------------------- medicines and complaints

type Med = {
  generic: string;
  brand?: string;
  strength?: string;
  form: string;
  dose: string;
  /** Morning-afternoon-night, e.g. "1-0-1" (same as the app). */
  frequency: string;
  timing: 'AFTER_FOOD' | 'BEFORE_FOOD' | 'ANY';
  days: number;
  en: string;
  te: string;
  category: 'LIST_O' | 'LIST_B';
  alternatives?: string[];
};

const PARACETAMOL: Med = {
  generic: 'Paracetamol', brand: 'Dolo', strength: '650 mg', form: 'Tablet', dose: '1 tablet', frequency: '1-1-1',
  timing: 'AFTER_FOOD', days: 3, en: 'Take after food. Not more than 3 tablets a day.',
  te: 'భోజనం తర్వాత వేసుకోండి. రోజుకు 3 మాత్రల కంటే ఎక్కువ వద్దు.', category: 'LIST_O', alternatives: ['Calpol 650'],
};
const PARACETAMOL_SYRUP: Med = {
  generic: 'Paracetamol', brand: 'Calpol', strength: '250 mg/5 ml', form: 'Syrup', dose: '5 ml', frequency: '1-1-1',
  timing: 'AFTER_FOOD', days: 3, en: 'Give after food, measure with the cup.', te: 'భోజనం తర్వాత, కప్పుతో కొలిచి ఇవ్వండి.',
  category: 'LIST_O',
};
const ORS: Med = {
  generic: 'Oral rehydration salts', brand: 'Electral', form: 'Powder', dose: '1 packet in 1 litre of clean water',
  frequency: '1-1-1', timing: 'ANY', days: 3, en: 'Sip through the day, and after every loose stool.',
  te: 'రోజంతా కొద్దికొద్దిగా, ప్రతి విరేచనం తర్వాత తాగండి.', category: 'LIST_O',
};
const ZINC: Med = {
  generic: 'Zinc sulphate', strength: '20 mg', form: 'Dispersible tablet', dose: '1 tablet', frequency: '1-0-0',
  timing: 'AFTER_FOOD', days: 14, en: 'Dissolve in a spoon of water. Give for all 14 days.',
  te: 'ఒక చెంచా నీటిలో కలిపి ఇవ్వండి. 14 రోజులూ ఇవ్వండి.', category: 'LIST_O',
};
const CETIRIZINE: Med = {
  generic: 'Cetirizine', strength: '10 mg', form: 'Tablet', dose: '1 tablet', frequency: '0-0-1', timing: 'ANY', days: 5,
  en: 'At night. It can make you sleepy.', te: 'రాత్రి వేసుకోండి. నిద్ర రావచ్చు.', category: 'LIST_O', alternatives: ['Okacet'],
};
const CALAMINE: Med = {
  generic: 'Calamine lotion', form: 'Lotion', dose: 'Apply a thin layer', frequency: '1-0-1', timing: 'ANY', days: 7,
  en: 'On the itchy skin only. Do not put in the eyes.', te: 'దురద ఉన్న చోట మాత్రమే రాయండి. కళ్ళలో పడకుండా చూడండి.',
  category: 'LIST_O',
};
const PARACETAMOL_500: Med = {
  ...PARACETAMOL, strength: '500 mg', brand: 'Crocin', frequency: '1-0-1', days: 5,
  en: 'After food, only on days with pain.', te: 'నొప్పి ఉన్న రోజుల్లో మాత్రమే, భోజనం తర్వాత.',
};

type Template = {
  en: string;
  te: string;
  meds: Med[];
  diagnosis: string;
  advice: string;
  specialty?: string;
  urgency?: 'ROUTINE' | 'PRIORITY';
  danger: string[];
};

const T: Record<string, Template[]> = {
  FEVER: [
    { en: 'Fever and body ache for 3 days', te: 'మూడు రోజులుగా జ్వరం, ఒళ్ళు నొప్పులు', meds: [PARACETAMOL], diagnosis: 'Acute febrile illness', advice: 'Drink plenty of fluids and rest.', danger: ['Fever for more than 3 more days', 'Bleeding from gums or nose', 'Too drowsy to wake'] },
    { en: 'Fever with headache since yesterday', te: 'నిన్నటి నుంచి జ్వరం, తలనొప్పి', meds: [PARACETAMOL], diagnosis: 'Acute febrile illness', advice: 'Fluids, rest, and sponge with lukewarm water.', danger: ['Stiff neck or confusion', 'Fever for more than 3 more days'] },
  ],
  FEVER_CHILD: [
    { en: 'Fever for 2 days, eating less', te: 'రెండు రోజులుగా జ్వరం, తక్కువ తింటున్నాడు', meds: [PARACETAMOL_SYRUP], diagnosis: 'Fever in a child', advice: 'Keep giving fluids and light food.', specialty: 'Paediatrics', danger: ['Fits', 'Not drinking', 'Very sleepy'] },
  ],
  FEVER_RASH: [
    { en: 'Fever with red spots on the body', te: 'జ్వరం, ఒంటిపై ఎర్రటి మచ్చలు', meds: [PARACETAMOL, CALAMINE], diagnosis: 'Fever with rash', advice: 'Fluids and rest. Avoid painkillers other than paracetamol.', urgency: 'PRIORITY', danger: ['Bleeding', 'Severe stomach pain', 'Spots turning dark'] },
  ],
  FEVER_BLEEDING: [
    { en: 'Fever with bleeding gums', te: 'జ్వరం, చిగుళ్ళ నుంచి రక్తం', meds: [PARACETAMOL], diagnosis: 'Fever with bleeding, referred for blood tests', advice: 'Go to the district hospital today for a blood test.', urgency: 'PRIORITY', danger: ['More bleeding', 'Black stools', 'Fainting'] },
  ],
  COUGH: [
    { en: 'Cough and cold for a week', te: 'వారం రోజులుగా దగ్గు, జలుబు', meds: [CETIRIZINE], diagnosis: 'Upper respiratory infection', advice: 'Steam inhalation twice a day, warm fluids.', danger: ['Breathlessness', 'Cough for more than 2 weeks', 'Blood in sputum'] },
  ],
  DIARRHOEA: [
    { en: 'Loose motions since yesterday', te: 'నిన్నటి నుంచి విరేచనాలు', meds: [ORS], diagnosis: 'Acute diarrhoea', advice: 'Drink boiled water. Wash hands with soap before eating.', danger: ['Blood in stools', 'Not passing urine', 'Very weak or drowsy'] },
  ],
  DIARRHOEA_CHILD: [
    { en: 'Child has loose motions for 2 days', te: 'బిడ్డకు రెండు రోజులుగా విరేచనాలు', meds: [ORS, ZINC], diagnosis: 'Acute diarrhoea in a child', advice: 'Keep breastfeeding or feeding. Boiled water only.', specialty: 'Paediatrics', urgency: 'PRIORITY', danger: ['Sunken eyes', 'Not drinking', 'Blood in stools'] },
  ],
  VOMITING: [
    { en: 'Vomiting since morning', te: 'ఉదయం నుంచి వాంతులు', meds: [ORS], diagnosis: 'Acute gastritis', advice: 'Small sips of fluid often. Light food.', danger: ['Vomiting blood', 'Cannot keep any fluid down'] },
  ],
  JAUNDICE: [
    { en: 'Yellow eyes and dark urine for 5 days', te: 'ఐదు రోజులుగా కళ్ళు పచ్చగా, మూత్రం ముదురు రంగులో', meds: [ORS], diagnosis: 'Jaundice, for liver function tests', advice: 'Boiled water only. Rest. Get the blood test at the PHC.', urgency: 'PRIORITY', danger: ['Confusion or drowsiness', 'Vomiting blood', 'Swelling of the stomach'] },
  ],
  RASH: [
    { en: 'Itchy rash on the arms for a week', te: 'వారం రోజులుగా చేతులపై దురదతో దద్దుర్లు', meds: [CETIRIZINE, CALAMINE], diagnosis: 'Contact dermatitis', advice: 'Keep the skin dry. Avoid new soaps.', specialty: 'Dermatology', danger: ['Rash spreading fast', 'Fever with the rash', 'Swelling of lips or face'] },
  ],
  OTHER: [
    { en: 'Knee pain while walking for a month', te: 'నెల రోజులుగా నడిచేటప్పుడు మోకాలి నొప్పి', meds: [PARACETAMOL_500], diagnosis: 'Knee pain, likely wear and tear', advice: 'Gentle exercises shown at the centre. Avoid squatting.', specialty: 'Orthopaedics', danger: ['Knee swollen and hot', 'Cannot stand'] },
    { en: 'Headache, came for a BP check', te: 'తలనొప్పి, బీపీ చూపించుకోవడానికి వచ్చాను', meds: [PARACETAMOL_500], diagnosis: 'Raised BP reading, to be rechecked', advice: 'Less salt. BP check again in 2 weeks at the centre.', danger: ['Severe headache with blurred vision', 'Chest pain', 'Weakness of one side'] },
    { en: 'Back pain after lifting', te: 'బరువు ఎత్తిన తర్వాత నడుము నొప్పి', meds: [PARACETAMOL_500], diagnosis: 'Low back strain', advice: 'Avoid lifting for a week. Warm compress.', specialty: 'Orthopaedics', danger: ['Weakness or numbness of legs', 'Loss of bladder control'] },
  ],
};

// ---------------------------------------------------------------- people

const MALE = ['Srinivas', 'Raju', 'Venkat', 'Narayana', 'Mallesh', 'Anjaiah', 'Ramulu', 'Krishna', 'Prasad', 'Yadaiah', 'Shankar', 'Ravi'];
const FEMALE = ['Padma', 'Sujatha', 'Renuka', 'Swapna', 'Anitha', 'Laxmamma', 'Kavitha', 'Bharathi', 'Manjula', 'Sarala', 'Jyothi', 'Radha'];
const BOYS = ['Charan', 'Sai', 'Rohit', 'Harsha'];
const GIRLS = ['Sravya', 'Divya', 'Keerthi', 'Pooja'];
const SURNAMES = ['Goud', 'Reddy', 'Yadav', 'Naik', 'Rao', 'Chary', 'Babu', 'Kumar'];

type Person = { id: string; age: number; sex: Sex; lang: string };

// ---------------------------------------------------------------- the world

type RadarRow = { booth: BoothKey; cluster: string; age: number; sex: Sex; at: Date };

export async function seedWorld(w: WorldInput, nowDate: Date = new Date()) {
  const now = nowDate.getTime();
  const rand = rng(20261130);
  const pick = <X>(xs: readonly X[]): X => xs[Math.floor(rand() * xs.length)]!;
  const between = (a: number, b: number) => a + rand() * (b - a);
  const keys: BoothKey[] = ['K', 'J', 'M', 'S', 'W'];

  // Rows, written in bulk at the end (children after parents).
  const patients: Prisma.PatientCreateManyInput[] = [];
  const sessions: Prisma.BoothSessionCreateManyInput[] = [];
  const consents: Prisma.ConsentCreateManyInput[] = [];
  const cases: Prisma.CaseCreateManyInput[] = [];
  const rxs: Prisma.PrescriptionCreateManyInput[] = [];
  const items: Prisma.PrescriptionItemCreateManyInput[] = [];
  const calls: Prisma.CallLogCreateManyInput[] = [];
  const plans: Prisma.FollowUpPlanCreateManyInput[] = [];
  const reminders: Prisma.ReminderCreateManyInput[] = [];
  const radarRows: RadarRow[] = [];
  const seenPatients = new Set<string>(); // for isFirstConsult

  // --- Filler patients: 14 per centre (10 adults, 4 children), local names and villages.
  const pool: Record<BoothKey, Person[]> = { K: [], J: [], M: [], S: [], W: [] };
  keys.forEach((k, bi) => {
    const b = w.booths[k];
    for (let i = 0; i < 14; i++) {
      const child = i >= 10;
      const sex: Sex = i % 2 ? 'FEMALE' : 'MALE';
      const first = child ? (sex === 'MALE' ? BOYS : GIRLS)[i % 4]! : (sex === 'MALE' ? MALE : FEMALE)[(i + bi * 3) % 12]!;
      const age = child ? 2 + ((i * 3 + bi) % 11) : 19 + ((i * 7 + bi * 5) % 54);
      const id = randomUUID();
      patients.push({
        id, name: `${first} ${SURNAMES[(i + bi) % SURNAMES.length]}`, age, sex,
        phone: `97${bi + 1}${String(i + 1).padStart(7, '0')}`, preferredLanguage: k === 'W' && i % 5 === 0 ? 'ur-IN' : 'te-IN',
        village: b.block ?? b.district, district: b.district, state: b.state,
      });
      pool[k].push({ id, age, sex, lang: k === 'W' && i % 5 === 0 ? 'ur-IN' : 'te-IN' });
    }
  });

  const consentRows = (sessionId: string, patientId: string, lang: string, at: Date) =>
    (['DATA', 'SHARE_DOCTOR', 'CALLS', 'RADAR'] as const).map((type) => ({
      patientId, sessionId, type, granted: true, language: lang, textVersion: `consent.${type}.v1`,
      capturedVia: 'VOICE' as const, createdAt: at,
    }));

  /** Teach-back result of the explanation call (the field the government metric reads). */
  const teachBack = (pass: boolean) => [
    { stepId: 'intro', result: 'HEARD' },
    { stepId: 'medicines', result: 'HEARD' },
    { stepId: 'teachback-1', result: pass ? 'CORRECT' : 'WRONG' },
    ...(pass ? [] : [{ stepId: 'teachback-2', result: 'UNCLEAR' }]),
  ];

  type Visit = {
    booth: BoothKey;
    who: Person;
    cluster: string;
    tpl: Template;
    at: Date; // case submitted
    doctorId: string;
    emergency?: boolean;
  };

  /** A finished visit: session → consents → case (closed) → signed prescription → explanation call → radar. */
  function addClosedVisit(v: Visit) {
    const sessionId = randomUUID();
    const caseId = randomUUID();
    const urgency = v.emergency ? 'EMERGENCY' : (v.tpl.urgency ?? 'ROUTINE');
    const t = v.at.getTime();
    const assignedAt = new Date(t + 20_000);
    const slaDueAt = new Date(assignedAt.getTime() + (v.emergency ? 2 : slaMinutes()) * MIN);
    // Most doctors open within the SLA; about 1 in 10 is late (an SLA breach on the government screens).
    const late = !v.emergency && rand() < 0.1;
    const openMin = v.emergency ? between(0.5, 1.8) : late ? between(slaMinutes() + 1, slaMinutes() + 12) : between(2, slaMinutes() - 2);
    const openedAt = new Date(assignedAt.getTime() + openMin * MIN);
    const closedAt = new Date(openedAt.getTime() + between(6, 18) * MIN);
    // Keep "today" visits in the past.
    const cap = (d: Date) => (d.getTime() > now - MIN ? new Date(now - MIN) : d);
    const first = !seenPatients.has(v.who.id);
    seenPatients.add(v.who.id);

    sessions.push({
      id: sessionId, boothId: w.booths[v.booth].id, patientId: v.who.id, operatorId: w.operators[v.booth],
      language: v.who.lang, state: v.emergency ? 'EMERGENCY' : 'END', emergency: !!v.emergency,
      startedAt: new Date(t - between(7, 12) * MIN), endedAt: cap(new Date(closedAt.getTime() + 2 * MIN)),
    });
    consents.push(...consentRows(sessionId, v.who.id, v.who.lang, new Date(t - 6 * MIN)));
    cases.push({
      id: caseId, sessionId, patientId: v.who.id, chiefComplaintEn: v.tpl.en, chiefComplaintOriginal: v.tpl.te,
      symptomJson: { demo: true }, specialtyRequired: v.tpl.specialty ?? 'General Medicine', urgency,
      status: v.emergency ? 'ESCALATED' : 'CLOSED', assignedDoctorId: v.doctorId, consultMode: 'ASYNC',
      isFirstConsult: first, slaDueAt, assignedAt, openedAt: cap(openedAt), closedAt: cap(closedAt), createdAt: v.at,
    });
    radarRows.push({ booth: v.booth, cluster: v.cluster, age: v.who.age, sex: v.who.sex, at: v.at });
    if (v.emergency) return; // sent to hospital by 108; no booth prescription

    const rxId = randomUUID();
    const signedAt = cap(new Date(closedAt.getTime() - MIN));
    rxs.push({
      id: rxId, caseId, doctorId: v.doctorId, status: 'SIGNED', provisionalDiagnosis: v.tpl.diagnosis,
      adviceEn: v.tpl.advice, followUpDays: 7, dangerSigns: v.tpl.danger, signedAt, createdAt: signedAt,
    });
    for (const m of v.tpl.meds) items.push(itemRow(rxId, m));
    // Explanation call after signing (R4); most reach teach-back, most patients restate it correctly.
    const answered = rand() < 0.9;
    calls.push({
      patientId: v.who.id, type: 'RX_EXPLAIN', language: v.who.lang, status: answered ? 'COMPLETED' : 'NO_ANSWER',
      script: { demo: true }, stepIndex: answered ? 4 : 0, responses: answered ? teachBack(rand() < 0.8) : [],
      relatedId: rxId, attempts: answered ? 1 : 3, createdAt: signedAt,
      startedAt: answered ? new Date(signedAt.getTime() + MIN) : null, endedAt: answered ? new Date(signedAt.getTime() + 5 * MIN) : null,
    });
    // About half say yes to reminder calls. Only courses that have already ended are seeded, so the
    // reminder job never starts calling filler patients during a demo.
    const course = Math.max(...v.tpl.meds.map((m) => m.days));
    if (rand() < 0.5 && signedAt.getTime() + (course + 1) * DAY < now) {
      const planId = randomUUID();
      plans.push({ id: planId, patientId: v.who.id, prescriptionId: rxId, optedIn: true, active: false, checkinDays: [3, 7], createdAt: signedAt });
      for (const r of planRows(signedAt, v.tpl.meds)) {
        reminders.push({ planId, medicineName: r.medicineName, dueAt: r.dueAt, status: rand() < 0.82 ? 'TAKEN' : 'MISSED', attempts: 1 });
      }
    }
  }

  function itemRow(prescriptionId: string, m: Med, confirmed = true): Prisma.PrescriptionItemCreateManyInput {
    return {
      prescriptionId, medicineGeneric: m.generic, medicineBrand: m.brand ?? null, strength: m.strength ?? null, form: m.form,
      dose: m.dose, frequency: m.frequency, timing: m.timing, durationDays: m.days, instructionsEn: m.en,
      instructionsPatient: m.te, allowedAlternatives: m.alternatives ?? [], category: m.category, confirmedByDoctor: confirmed,
    };
  }

  /** One reminder per slot per day (08:00, 14:00, 20:00 IST), like planReminders() in the app. */
  function planRows(start: Date, meds: Med[]): { dueAt: Date; medicineName: string }[] {
    const out: { dueAt: Date; medicineName: string }[] = [];
    const day0 = istDayStart(start.getTime());
    const slots = [8, 14, 20];
    const longest = Math.max(...meds.map((m) => m.days));
    for (let d = 0; d <= longest; d++) {
      slots.forEach((h, si) => {
        const due = meds.filter((m) => d < m.days && m.frequency.split('-')[si] === '1').map((m) => m.generic);
        const at = day0 + d * DAY + h * HOUR;
        if (due.length && at > start.getTime()) out.push({ dueAt: new Date(at), medicineName: [...new Set(due)].join(', ') });
      });
    }
    return out;
  }

  /** Who sees a filler case: children → paediatrics, skin → dermatology, joints → orthopaedics, else GP. */
  const doctorFor = (tpl: Template) =>
    tpl.specialty === 'Paediatrics' ? w.doctors.sharma
    : tpl.specialty === 'Dermatology' ? w.doctors.begum
    : tpl.specialty === 'Orthopaedics' ? w.doctors.iyer
    : w.doctors.rao;

  /** Filler visits for one centre and illness group, at these IST days ago (0 = today). */
  function group(booth: BoothKey, cluster: string, daysAgo: number[]) {
    for (const d of daysAgo) {
      const kids = pool[booth].filter((p) => p.age < 15);
      const adults = pool[booth].filter((p) => p.age >= 15);
      const childish = (cluster === 'DIARRHOEA' || cluster === 'FEVER') && rand() < 0.3;
      const who = childish ? pick(kids) : pick(adults);
      const tpl =
        who.age < 15 && cluster === 'DIARRHOEA' ? T.DIARRHOEA_CHILD![0]!
        : who.age < 15 && cluster === 'FEVER' ? T.FEVER_CHILD![0]!
        : pick(T[cluster] ?? T.OTHER!);
      addClosedVisit({ booth, who, cluster, tpl, at: dayAt(now, d, between(9, 17)), doctorId: doctorFor(tpl) });
    }
  }

  /** `n` days ago spread evenly over each 7-day window, newest window first. */
  const weeks = (...perWindow: number[]) =>
    perWindow.flatMap((n, wi) => Array.from({ length: n }, (_, i) => wi * 7 + Math.min(6, Math.floor(((i + 0.5) * 7) / n))));

  // --- Kothapalli fever-with-rash: exactly the live-demo warm-up (5 this week, 3 a week before).
  //     The next case raises the alert on stage (scripts/smoke.ts checks this).
  for (const d of radarWarmupOffsetsDays()) {
    const who = pick(pool.K.filter((p) => p.age >= 15));
    addClosedVisit({ booth: 'K', who, cluster: 'FEVER_RASH', tpl: T.FEVER_RASH![0]!, at: new Date(now - d * DAY), doctorId: w.doctors.rao });
  }
  // --- Everyday illness at each centre (steady; no alert).
  group('K', 'FEVER', weeks(5, 5, 4, 5, 5));
  group('K', 'COUGH', weeks(3, 2, 3, 2, 2));
  group('K', 'OTHER', weeks(1, 1, 1, 1, 1));
  group('J', 'FEVER', weeks(2, 2, 2, 2, 2));
  group('J', 'OTHER', weeks(2, 1, 1, 2, 1));
  group('M', 'DIARRHOEA', weeks(2, 1, 2, 1, 1));
  group('M', 'FEVER_BLEEDING', [3, 16]);
  group('M', 'OTHER', weeks(1, 2, 1, 1, 1));
  group('S', 'FEVER', weeks(5, 4, 4, 4, 4));
  group('S', 'VOMITING', weeks(2, 1, 1, 1, 1));
  group('S', 'OTHER', weeks(1, 1, 1, 1, 0));
  group('W', 'FEVER', weeks(5, 4, 4, 4, 4));
  group('W', 'RASH', weeks(1, 1, 1, 1, 0));
  group('W', 'OTHER', weeks(1, 1, 0, 1, 1));
  // --- Nalgonda town cough: a spike 12–18 days ago was raised, reviewed and dismissed as seasonal.
  group('J', 'COUGH', [1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 23, 26, 28, 30, 33, 35, 37, 40, 42, 44, 47]);
  // --- Miryalaguda fever: rising this week (alert under review by the surveillance officer).
  group('M', 'FEVER', [0, 1, 1, 2, 2, 3, 3, 4, 5, 6, 8, 10, 12, 15, 17, 19, 22, 24, 26, 29, 31, 33, 36]);
  // --- Chivvemla (Suryapet) diarrhoea: rising in the last few days (new alert, not yet reviewed).
  group('S', 'DIARRHOEA', [0, 1, 1, 2, 3, 4, 5, 8, 11, 15, 18, 22, 25, 29, 32, 36]);
  // --- Wyra (Khammam) jaundice: a confirmed cluster about 3 weeks ago, now falling.
  group('W', 'JAUNDICE', [5, 10, 15, 20, 21, 22, 23, 24, 25, 26, 29, 36, 43, 50, 57]);

  // --- Emergencies (108 called at the booth; R2): one 4 days ago at Wyra, one today at Chivvemla.
  const emergencyTpl: Template = { en: 'Severe chest pain with sweating', te: 'ఛాతీలో తీవ్రమైన నొప్పి, చెమటలు', meds: [], diagnosis: '', advice: '', specialty: 'Cardiology', danger: [] };
  addClosedVisit({ booth: 'W', who: pick(pool.W.filter((p) => p.age >= 50)), cluster: 'OTHER', tpl: emergencyTpl, at: dayAt(now, 4, 11), doctorId: w.doctors.mehta, emergency: true });
  addClosedVisit({ booth: 'S', who: pick(pool.S.filter((p) => p.age >= 50)), cluster: 'OTHER', tpl: emergencyTpl, at: dayAt(now, 0, 9.5), doctorId: w.doctors.mehta, emergency: true });

  // --- Lakshmi and Ravi: real-looking histories for the patient app (and the ABHA look-up at the booth).
  const afterBulk = await patientAppHistories(w, now, { sessions, consents, cases, rxs, items, calls, plans, reminders, radarRows, seenPatients, itemRow, planRows, teachBack, consentRows });

  // ------------------------------------------------------------ write
  await prisma.patient.createMany({ data: patients });
  await prisma.boothSession.createMany({ data: sessions });
  await prisma.consent.createMany({ data: consents });
  await prisma.case.createMany({ data: cases });
  await prisma.prescription.createMany({ data: rxs });
  await prisma.prescriptionItem.createMany({ data: items });
  await prisma.callLog.createMany({ data: calls });
  await prisma.followUpPlan.createMany({ data: plans });
  await prisma.reminder.createMany({ data: reminders });
  await afterBulk(); // Ravi's report, access grants, booked reviews (need the rows above)

  // --- Doctors' open cases (rich, opened, cited) — also add their radar rows.
  const active = await activeCases(w, now, radarRows);

  // --- Radar events (anonymised: area, cluster, age band, sex, week; no patient link, R13).
  await prisma.radarEvent.createMany({
    data: radarRows.map((r) => {
      const b = w.booths[r.booth];
      return { state: b.state, district: b.district, block: b.block, villageCode: b.villageCode, cluster: r.cluster, ageBand: ageBand(r.age), sex: r.sex, week: isoWeek(r.at), createdAt: r.at };
    }),
  });

  // --- Alerts, raised when the app's rule would have raised them, then reviewed by the officer.
  const alerts = await seedAlerts(w, now, radarRows);

  return { cases: cases.length + active, radarEvents: radarRows.length, alerts, patients: patients.length };
}

// ---------------------------------------------------------------- radar alerts

type Group = { booth: BoothKey; cluster: string };

/** observed / baseline at time `t` for one centre + illness, exactly as detectAlerts() counts them. */
function windowStats(rows: RadarRow[], g: Group, t: number) {
  const { windowMs } = radarRule();
  const counts = [0, 0, 0, 0, 0];
  for (const r of rows) {
    if (r.booth !== g.booth || r.cluster !== g.cluster) continue;
    const age = t - r.at.getTime();
    if (age < 0) continue;
    const idx = Math.floor(age / windowMs);
    if (idx <= 4) counts[idx]! += 1;
  }
  const observed = counts[0]!;
  const baseline = Math.max(1, (counts[1]! + counts[2]! + counts[3]! + counts[4]!) / 4);
  return { observed, baseline, ratio: observed / baseline };
}

const fires = (s: { observed: number; ratio: number }) => s.observed >= radarRule().kMin && s.ratio >= radarRule().ratio;

/** The moment a case first tipped this group over the alert rule, searching after `from`. */
function firstTrigger(rows: RadarRow[], g: Group, from: number): number {
  const times = rows.filter((r) => r.booth === g.booth && r.cluster === g.cluster && r.at.getTime() > from).map((r) => r.at.getTime()).sort((a, b) => a - b);
  for (const t of times) if (fires(windowStats(rows, g, t))) return t;
  throw new Error(`[seed] ${g.booth}/${g.cluster} never reaches the alert rule: adjust the demo numbers`);
}

async function seedAlerts(w: WorldInput, now: number, rows: RadarRow[]) {
  const { windowMs } = radarRule();
  const plan: { g: Group; from: number; status: 'NEW' | 'UNDER_REVIEW' | 'CONFIRMED' | 'DISMISSED'; notes: (at: Date) => string[] }[] = [
    {
      g: { booth: 'J', cluster: 'COUGH' }, from: now - 30 * DAY, status: 'DISMISSED',
      notes: (at) => [
        `[${new Date(at.getTime() + 3 * HOUR).toISOString()}] UNDER_REVIEW: Checking with the Nalgonda PHC.`,
        `[${new Date(at.getTime() + 26 * HOUR).toISOString()}] DISMISSED: Seasonal cough, same as this time last year. No fever cluster, no hospital admissions.`,
      ],
    },
    {
      g: { booth: 'W', cluster: 'JAUNDICE' }, from: now - 40 * DAY, status: 'CONFIRMED',
      notes: (at) => [
        `[${new Date(at.getTime() + 2 * HOUR).toISOString()}] UNDER_REVIEW: Rapid response team sent to Wyra.`,
        `[${new Date(at.getTime() + 2 * DAY).toISOString()}] CONFIRMED: Hepatitis A confirmed in 4 samples. Village tank chlorinated, boiled-water advice given. New cases falling.`,
      ],
    },
    {
      g: { booth: 'M', cluster: 'FEVER' }, from: now - windowMs, status: 'UNDER_REVIEW',
      notes: (at) => [`[${new Date(Math.min(now - 30 * MIN, at.getTime() + 5 * HOUR)).toISOString()}] UNDER_REVIEW: Asked the Miryalaguda PHC for dengue test results and a fever survey.`],
    },
    { g: { booth: 'S', cluster: 'DIARRHOEA' }, from: now - windowMs, status: 'NEW', notes: () => [] },
  ];

  const open: Group[] = [];
  for (const a of plan) {
    const t = firstTrigger(rows, a.g, a.from);
    const s = windowStats(rows, a.g, t);
    const b = w.booths[a.g.booth];
    await prisma.radarAlert.create({
      data: {
        district: b.district, areaCode: areaOf(b), cluster: a.g.cluster, windowDays: Math.round(windowMs / DAY),
        observed: s.observed, baseline: s.baseline, ratio: Math.round(s.ratio * 100) / 100, status: a.status,
        reviewedBy: a.status === 'NEW' ? null : w.dsoUserId, notes: a.notes(new Date(t)).join('\n') || null, createdAt: new Date(t),
      },
    });
    if ((a.status === 'NEW' || a.status === 'UNDER_REVIEW') && t > now - windowMs) open.push(a.g);
  }

  // Self-check: right now, no centre + illness may meet the rule without an open alert, or the worker
  // would add its own alert within 5 minutes. And the live demo needs Kothapalli fever-with-rash at 5.
  const groups = new Map<string, Group>();
  for (const r of rows) groups.set(`${r.booth}|${r.cluster}`, { booth: r.booth, cluster: r.cluster });
  for (const g of groups.values()) {
    const s = windowStats(rows, g, now);
    const isOpen = open.some((o) => o.booth === g.booth && o.cluster === g.cluster);
    if (fires(s) && !isOpen) throw new Error(`[seed] ${g.booth}/${g.cluster} would raise an alert by itself (${s.observed} vs ${s.baseline}): adjust the demo numbers`);
    if (!fires(s) && isOpen) throw new Error(`[seed] ${g.booth}/${g.cluster} has an open alert but is no longer rising: adjust the demo numbers`);
  }
  const kothapalli = windowStats(rows, { booth: 'K', cluster: 'FEVER_RASH' }, now);
  if (kothapalli.observed !== 5 || kothapalli.baseline !== 3) {
    throw new Error(`[seed] Kothapalli fever-with-rash must be 5 vs 3 for the live demo, got ${kothapalli.observed} vs ${kothapalli.baseline}`);
  }
  return plan.length;
}

// ---------------------------------------------------------------- patient-app histories

type Sink = {
  sessions: Prisma.BoothSessionCreateManyInput[];
  consents: Prisma.ConsentCreateManyInput[];
  cases: Prisma.CaseCreateManyInput[];
  rxs: Prisma.PrescriptionCreateManyInput[];
  items: Prisma.PrescriptionItemCreateManyInput[];
  calls: Prisma.CallLogCreateManyInput[];
  plans: Prisma.FollowUpPlanCreateManyInput[];
  reminders: Prisma.ReminderCreateManyInput[];
  radarRows: RadarRow[];
  seenPatients: Set<string>;
  itemRow: (rxId: string, m: Med, confirmed?: boolean) => Prisma.PrescriptionItemCreateManyInput;
  planRows: (start: Date, meds: Med[]) => { dueAt: Date; medicineName: string }[];
  teachBack: (pass: boolean) => { stepId: string; result: string }[];
  consentRows: (sessionId: string, patientId: string, lang: string, at: Date) => Prisma.ConsentCreateManyInput[];
};

const AMLODIPINE: Med = {
  generic: 'Amlodipine', brand: 'Amlong', strength: '5 mg', form: 'Tablet', dose: '1 tablet', frequency: '1-0-0', timing: 'AFTER_FOOD',
  days: 30, en: 'Every morning, even when you feel well.', te: 'ప్రతి ఉదయం వేసుకోండి, బాగున్నా కూడా ఆపవద్దు.', category: 'LIST_B',
};
const METFORMIN: Med = {
  generic: 'Metformin', brand: 'Glycomet', strength: '500 mg', form: 'Tablet', dose: '1 tablet', frequency: '1-0-1', timing: 'AFTER_FOOD',
  days: 30, en: 'After breakfast and after dinner.', te: 'అల్పాహారం తర్వాత, రాత్రి భోజనం తర్వాత.', category: 'LIST_B',
};

/**
 * Lakshmi (62, high BP): first visit ~5 weeks ago (paracetamol only: first async consult, R10), follow-up
 * 10 days ago with amlodipine for 30 days, reminders every morning, check-ins on days 3 and 7, next
 * review booked. Ravi (50, diabetes): fever 25 days ago, diabetes follow-up 6 days ago with metformin twice
 * a day and an HbA1c report. Both explanation calls passed teach-back. Each still has a current access
 * grant for their doctor (R11: time-bound; records stay when it ends).
 */
async function patientAppHistories(w: WorldInput, now: number, s: Sink): Promise<() => Promise<void>> {
  const K = w.booths.K;
  const visit = (opts: {
    patientId: string; age: number; sex: Sex; daysAgo: number; hour: number; en: string; te: string; cluster: string; meds: Med[];
    diagnosis: string; advice: string; adviceTe: string; followUpDays: number; danger: string[]; dangerTe: string[];
    plan?: boolean; checkinDone?: number[];
  }) => {
    const at = dayAt(now, opts.daysAgo, opts.hour);
    const sessionId = randomUUID();
    const caseId = randomUUID();
    const rxId = randomUUID();
    const assignedAt = new Date(at.getTime() + 20_000);
    const openedAt = new Date(assignedAt.getTime() + 6 * MIN);
    const signedAt = new Date(openedAt.getTime() + 11 * MIN);
    const first = !s.seenPatients.has(opts.patientId);
    s.seenPatients.add(opts.patientId);
    s.sessions.push({
      id: sessionId, boothId: K.id, patientId: opts.patientId, operatorId: w.operators.K, language: 'te-IN', state: 'END',
      startedAt: new Date(at.getTime() - 9 * MIN), endedAt: new Date(signedAt.getTime() + 3 * MIN),
    });
    s.consents.push(...s.consentRows(sessionId, opts.patientId, 'te-IN', new Date(at.getTime() - 7 * MIN)));
    s.cases.push({
      id: caseId, sessionId, patientId: opts.patientId, chiefComplaintEn: opts.en, chiefComplaintOriginal: opts.te,
      symptomJson: { demo: true }, specialtyRequired: 'General Medicine', urgency: 'ROUTINE', status: 'CLOSED',
      assignedDoctorId: w.doctors.rao, consultMode: 'ASYNC', isFirstConsult: first, slaDueAt: new Date(assignedAt.getTime() + 15 * MIN),
      assignedAt, openedAt, closedAt: signedAt, createdAt: at,
    });
    s.rxs.push({
      id: rxId, caseId, doctorId: w.doctors.rao, status: 'SIGNED', provisionalDiagnosis: opts.diagnosis, adviceEn: opts.advice,
      advicePatient: opts.adviceTe, followUpDays: opts.followUpDays, dangerSigns: opts.danger, dangerSignsPatient: opts.dangerTe,
      signedAt, createdAt: signedAt,
    });
    for (const m of opts.meds) s.items.push(s.itemRow(rxId, m));
    s.calls.push({
      patientId: opts.patientId, type: 'RX_EXPLAIN', language: 'te-IN', status: 'COMPLETED', script: { demo: true }, stepIndex: 4,
      responses: [...s.teachBack(true), ...(opts.plan ? [{ stepId: 'optin', result: 'YES' }] : [])], relatedId: rxId, attempts: 1,
      createdAt: new Date(signedAt.getTime() + MIN), startedAt: new Date(signedAt.getTime() + 2 * MIN), endedAt: new Date(signedAt.getTime() + 6 * MIN),
    });
    s.radarRows.push({ booth: 'K', cluster: opts.cluster, age: opts.age, sex: opts.sex, at });
    if (opts.plan) {
      const planId = randomUUID();
      const checkinDays = [...new Set([3, 7, opts.followUpDays])].sort((a, b) => a - b);
      s.plans.push({ id: planId, patientId: opts.patientId, prescriptionId: rxId, optedIn: true, active: true, checkinDays, createdAt: signedAt });
      let n = 0;
      for (const r of s.planRows(signedAt, opts.meds)) {
        // Past doses: taken, a couple missed. Today's and future doses: still to come.
        const past = r.dueAt.getTime() < now; // nothing left due-but-pending, so no call fires on start-up
        s.reminders.push({ planId, medicineName: r.medicineName, dueAt: r.dueAt, status: past ? (++n % 6 === 0 ? 'MISSED' : 'TAKEN') : 'PENDING', attempts: past ? 1 : 0 });
      }
      for (const d of opts.checkinDone ?? []) {
        const callAt = new Date(istDayStart(signedAt.getTime()) + d * DAY + 10 * HOUR);
        s.calls.push({
          patientId: opts.patientId, type: 'CHECKIN', language: 'te-IN', status: 'COMPLETED', script: { demo: true }, stepIndex: 2,
          responses: [{ stepId: 'feeling', result: 'BETTER' }, { stepId: 'danger', result: 'NO' }], relatedId: planId, attempts: 1,
          createdAt: callAt, startedAt: callAt, endedAt: new Date(callAt.getTime() + 3 * MIN),
        });
      }
    }
    return { caseId, sessionId, at };
  };

  // Lakshmi
  visit({
    patientId: w.lakshmiId, age: 62, sex: 'FEMALE', daysAgo: 38, hour: 10.5, en: 'Headache in the mornings', te: 'ఉదయాల్లో తలనొప్పి', cluster: 'OTHER',
    meds: [{ ...PARACETAMOL_500, days: 3 }], diagnosis: 'Headache; BP 152/94, already on amlodipine from the district hospital',
    advice: 'Keep taking your BP medicine. Less salt. BP check in 4 weeks.', adviceTe: 'బీపీ మందు ఆపకుండా వేసుకోండి. ఉప్పు తగ్గించండి. 4 వారాల్లో మళ్ళీ బీపీ చూపించుకోండి.',
    followUpDays: 28, danger: ['Severe headache with blurred vision', 'Weakness of one side'], dangerTe: ['కళ్ళు మసకబారుతూ తీవ్రమైన తలనొప్పి', 'ఒక వైపు బలహీనత'],
  });
  const l2 = visit({
    patientId: w.lakshmiId, age: 62, sex: 'FEMALE', daysAgo: 10, hour: 11, en: 'BP review, knees paining', te: 'బీపీ చూపించుకోవడానికి, మోకాళ్ళ నొప్పి', cluster: 'OTHER',
    meds: [AMLODIPINE], diagnosis: 'Hypertension, controlled (BP 138/86); knee arthritis',
    advice: 'Amlodipine every morning for 30 days. Walk 20 minutes a day. Review in 14 days.', adviceTe: '30 రోజులు ప్రతి ఉదయం ఆమ్లోడిపిన్. రోజుకు 20 నిమిషాలు నడవండి. 14 రోజుల్లో మళ్ళీ రండి.',
    followUpDays: 14, danger: ['Chest pain', 'Swelling of feet', 'Severe headache'], dangerTe: ['ఛాతీ నొప్పి', 'కాళ్ళ వాపు', 'తీవ్రమైన తలనొప్పి'],
    plan: true, checkinDone: [3, 7],
  });
  // Ravi
  visit({
    patientId: w.raviId, age: 50, sex: 'MALE', daysAgo: 25, hour: 9.5, en: 'Fever and body ache for 2 days', te: 'రెండు రోజులుగా జ్వరం, ఒళ్ళు నొప్పులు', cluster: 'FEVER',
    meds: [PARACETAMOL], diagnosis: 'Acute febrile illness', advice: 'Fluids and rest. Check sugar at the centre next week.', adviceTe: 'నీళ్ళు ఎక్కువగా తాగండి, విశ్రాంతి తీసుకోండి. వచ్చే వారం షుగర్ చూపించుకోండి.',
    followUpDays: 7, danger: ['Fever for more than 3 more days', 'Too drowsy to wake'], dangerTe: ['ఇంకా 3 రోజులకు మించి జ్వరం', 'లేపినా లేవనంత మగత'],
  });
  const r2 = visit({
    patientId: w.raviId, age: 50, sex: 'MALE', daysAgo: 6, hour: 10, en: 'Diabetes review, sugar high on the meter', te: 'షుగర్ చూపించుకోవడానికి, మీటర్‌లో షుగర్ ఎక్కువ', cluster: 'OTHER',
    meds: [METFORMIN], diagnosis: 'Type 2 diabetes, not controlled (HbA1c 8.1%)',
    advice: 'Metformin after breakfast and dinner. Less rice and sweets. Walk daily. Review in 30 days.', adviceTe: 'అల్పాహారం, రాత్రి భోజనం తర్వాత మెట్‌ఫార్మిన్. అన్నం, తీపి తగ్గించండి. రోజూ నడవండి. 30 రోజుల్లో మళ్ళీ రండి.',
    followUpDays: 30, danger: ['Very thirsty and passing a lot of urine', 'Sweating and shaking (low sugar)', 'A wound on the foot that does not heal'], dangerTe: ['విపరీతమైన దాహం, ఎక్కువగా మూత్రం', 'చెమటలు, వణుకు (షుగర్ తగ్గడం)', 'కాలికి మానని గాయం'],
    plan: true, checkinDone: [3],
  });
  // Ravi's HbA1c report, current access grants (R11) and booked reviews: written after the bulk rows.
  return async () => {
    await prisma.reportDoc.create({
      data: {
        patientId: w.raviId, sessionId: r2.sessionId,
        fileUrl: svgUrl('Nalgonda Diagnostics: HbA1c', 'Ravi Kumar · 50 M · DEMO REPORT', ['HbA1c 8.1 %  (target below 7)  HIGH', 'Fasting glucose 168 mg/dL  HIGH']),
        docType: 'LAB', ocrText: 'HbA1c 8.1 %, fasting glucose 168 mg/dL', aiSummary: { title: 'HbA1c', findings: ['HbA1c 8.1% (high)', 'Fasting glucose 168 mg/dL (high)'] },
        reportDate: dayAt(now, 7, 9), uploadedAt: dayAt(now, 6, 10),
      },
    });
    for (const caseId of [l2.caseId, r2.caseId]) {
      await prisma.accessGrant.create({
        data: { caseId, doctorId: w.doctors.rao, grantedAt: new Date(now - 2 * HOUR), expiresAt: new Date(now + 22 * HOUR), reason: 'follow-up review' },
      });
    }
    await prisma.appointment.createMany({
      data: [
        { patientId: w.lakshmiId, boothId: K.id, specialty: 'General Medicine', slotStart: dayAt(now, -4, 11), mode: 'BOOTH' },
        { patientId: w.raviId, boothId: K.id, specialty: 'General Medicine', slotStart: dayAt(now, -3, 10.5), mode: 'BOOTH' },
      ],
    });
  };
}

function svgUrl(title: string, sub: string, lines: string[]): string {
  const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="${110 + lines.length * 30}" font-family="sans-serif"><rect width="100%" height="100%" fill="#fff" stroke="#999"/><text x="24" y="40" font-size="22" font-weight="bold">${esc(title)}</text><text x="24" y="70" font-size="14" fill="#555">${esc(sub)}</text>${lines.map((l, i) => `<text x="24" y="${115 + i * 30}" font-size="16">${esc(l)}</text>`).join('')}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// ---------------------------------------------------------------- doctors' open cases

type Cite = { kind: 'patient_statement' | 'report' | 'vitals' | 'history'; ref: string; label: string };

type ActiveSpec = {
  booth: BoothKey;
  doctor: keyof WorldInput['doctors'];
  patient: { name: string; age: number; sex: Sex; phone: string; lang: string; history?: { type: 'CONDITION' | 'MEDICATION' | 'ALLERGY'; value: string }[] };
  cluster: string;
  urgency: 'ROUTINE' | 'PRIORITY';
  specialty: string;
  status: 'IN_REVIEW' | 'RX_DRAFTED';
  hour: number; // today, IST
  openedAfterMin: number;
  said: [string, string][]; // [original, English]
  points: string[];
  vitals: { bpSys?: number; bpDia?: number; pulse?: number; spo2?: number; tempC?: number; weightKg?: number };
  oneLine: string;
  highlights: { severity: 'CRITICAL' | 'IMPORTANT' | 'INFO'; text: string; said?: number[]; vitals?: boolean; report?: boolean }[];
  symptoms: { text: string; said: number[] }[];
  medicines?: { text: string; said: number[] }[];
  allergies?: { text: string; said: number[] }[];
  considerations: { category: string; rationale: string }[];
  report?: { title: string; lines: string[]; summary: string; findings: string[] };
  draft?: Med[];
  qa?: { q: string; a: string | null; said?: number[] };
};

const ACTIVE: ActiveSpec[] = [
  {
    booth: 'K', doctor: 'rao', cluster: 'FEVER', urgency: 'ROUTINE', specialty: 'General Medicine', status: 'IN_REVIEW', hour: 9.2, openedAfterMin: 6,
    patient: { name: 'Venkatesh Goud', age: 52, sex: 'MALE', phone: '9000000004', lang: 'te-IN', history: [{ type: 'CONDITION', value: 'High BP' }] },
    said: [
      ['మూడు రోజులుగా జ్వరం, ఒళ్ళు నొప్పులు. రాత్రి జ్వరం ఎక్కువ అవుతుంది.', 'Fever and body ache for three days. The fever goes up at night.'],
      ['బీపీకి మందు వేసుకుంటున్నాను, పేరు గుర్తు లేదు.', 'I take a medicine for BP, I do not remember the name.'],
      ['దగ్గు లేదు, విరేచనాలు లేవు.', 'No cough, no loose motions.'],
    ],
    points: ['Fever for 3 days, worse at night', 'Body ache', 'No cough, no loose motions', 'High BP (pressure), takes a medicine, name not known'],
    vitals: { bpSys: 142, bpDia: 90, pulse: 98, spo2: 97, tempC: 38.6, weightKg: 71 },
    oneLine: '52-year-old man with 3 days of fever, worse at night, and body ache; on an unnamed BP medicine.',
    highlights: [
      { severity: 'IMPORTANT', text: 'Temperature 101.5 °F at the booth, pulse 98', vitals: true },
      { severity: 'INFO', text: 'BP medicine name not known: ask the family to bring the strip', said: [1] },
    ],
    symptoms: [{ text: 'Fever for 3 days, worse at night', said: [0] }, { text: 'Body ache', said: [0] }, { text: 'No cough, no loose motions', said: [2] }],
    medicines: [{ text: 'A BP medicine, name not known', said: [1] }],
    considerations: [{ category: 'Viral fever', rationale: 'Short fever with body ache, no focus.' }, { category: 'Dengue to be excluded', rationale: 'Fever season in the district; check platelets if fever continues.' }],
  },
  {
    booth: 'J', doctor: 'rao', cluster: 'COUGH', urgency: 'ROUTINE', specialty: 'General Medicine', status: 'IN_REVIEW', hour: 10.1, openedAfterMin: 4,
    patient: { name: 'Saritha Yadav', age: 34, sex: 'FEMALE', phone: '9000000005', lang: 'te-IN' },
    said: [
      ['రెండు వారాలుగా దగ్గు, సాయంత్రం కొద్దిగా జ్వరం వస్తుంది.', 'Cough for two weeks, a little fever in the evenings.'],
      ['కళ్ళె వస్తుంది, రక్తం రాలేదు.', 'There is phlegm, no blood.'],
      ['ఆకలి తగ్గింది.', 'My appetite is less.'],
    ],
    points: ['Cough for 2 weeks with phlegm, no blood', 'Mild fever in the evenings', 'Eating less'],
    vitals: { bpSys: 118, bpDia: 76, pulse: 92, spo2: 96, tempC: 37.8, weightKg: 49 },
    oneLine: '34-year-old woman with 2 weeks of productive cough, evening fever and poor appetite.',
    highlights: [
      { severity: 'IMPORTANT', text: 'Cough for 2 weeks with evening fever', said: [0] },
      { severity: 'INFO', text: 'Weight 49 kg, SpO₂ 96%', vitals: true },
    ],
    symptoms: [{ text: 'Cough with phlegm for 2 weeks, no blood', said: [0, 1] }, { text: 'Mild fever in the evenings', said: [0] }, { text: 'Poor appetite', said: [2] }],
    considerations: [{ category: 'Tuberculosis to be excluded', rationale: 'Cough over 2 weeks with evening fever: sputum test as per programme.' }, { category: 'Lower respiratory infection', rationale: 'Productive cough with low-grade fever.' }],
    qa: { q: 'Has anyone at home had TB?', a: null },
  },
  {
    booth: 'M', doctor: 'rao', cluster: 'FEVER', urgency: 'ROUTINE', specialty: 'General Medicine', status: 'RX_DRAFTED', hour: 9.6, openedAfterMin: 8,
    patient: { name: 'Ramesh Naik', age: 41, sex: 'MALE', phone: '9000000006', lang: 'te-IN' },
    said: [
      ['నాలుగు రోజులుగా జ్వరం, తలనొప్పి, కీళ్ళ నొప్పులు.', 'Fever for four days, headache and joint pains.'],
      ['మా ఊర్లో చాలా మందికి జ్వరాలు వస్తున్నాయి.', 'Many people in our village have fever.'],
      ['చిగుళ్ళ నుంచి రక్తం రాలేదు.', 'No bleeding from the gums.'],
    ],
    points: ['Fever for 4 days', 'Headache and joint pains', 'Many people in the village have fever', 'No bleeding from the gums'],
    vitals: { bpSys: 124, bpDia: 80, pulse: 104, spo2: 98, tempC: 38.9, weightKg: 66 },
    oneLine: '41-year-old man with 4 days of fever, headache and joint pains; fever in many people in his village.',
    highlights: [
      { severity: 'IMPORTANT', text: 'Many fever cases in his village (Miryalaguda fever alert under review)', said: [1] },
      { severity: 'IMPORTANT', text: 'Temperature 102 °F, pulse 104', vitals: true },
    ],
    symptoms: [{ text: 'Fever for 4 days', said: [0] }, { text: 'Headache and joint pains', said: [0] }, { text: 'No bleeding from the gums', said: [2] }],
    considerations: [{ category: 'Dengue to be excluded', rationale: 'Fever with joint pains during a local fever cluster; platelet count advised.' }, { category: 'Viral fever', rationale: 'No bleeding, no focus of infection.' }],
    draft: [PARACETAMOL, { ...ORS, days: 3, en: 'Drink through the day to stay hydrated.', te: 'రోజంతా కొద్దికొద్దిగా తాగండి.' }],
  },
  {
    booth: 'S', doctor: 'mehta', cluster: 'OTHER', urgency: 'PRIORITY', specialty: 'Cardiology', status: 'IN_REVIEW', hour: 10.6, openedAfterMin: 3,
    patient: { name: 'Mohammed Ismail', age: 58, sex: 'MALE', phone: '9000000007', lang: 'ur-IN', history: [{ type: 'CONDITION', value: 'Diabetes' }, { type: 'MEDICATION', value: 'Metformin 500 mg twice a day' }] },
    said: [
      ['ایک ہفتے سے چلنے پر سینے میں بھاری پن ہوتا ہے، آرام کرنے سے ٹھیک ہو جاتا ہے۔', 'For a week, my chest feels heavy when I walk; it settles with rest.'],
      ['شوگر کی دوائی لیتا ہوں۔', 'I take a medicine for sugar.'],
      ['ابھی درد نہیں ہے۔', 'There is no pain right now.'],
    ],
    points: ['Chest heaviness on walking for a week, settles with rest', 'No pain right now', 'Diabetes (sugar), takes metformin'],
    vitals: { bpSys: 150, bpDia: 94, pulse: 88, spo2: 97, tempC: 36.9, weightKg: 82 },
    oneLine: '58-year-old diabetic man with a week of exertional chest heaviness relieved by rest; pain-free now.',
    highlights: [
      { severity: 'CRITICAL', text: 'Chest heaviness on exertion, relieved by rest, in a diabetic', said: [0, 1] },
      { severity: 'IMPORTANT', text: 'BP 150/94 at the booth', vitals: true },
      { severity: 'INFO', text: 'ECG from last month: no acute changes', report: true },
    ],
    symptoms: [{ text: 'Chest heaviness on walking for a week, settles with rest', said: [0] }, { text: 'No pain now', said: [2] }],
    medicines: [{ text: 'Metformin (for sugar)', said: [1] }],
    considerations: [{ category: 'Stable angina to be excluded', rationale: 'Exertional chest heaviness relieved by rest; diabetic, raised BP.' }],
    report: { title: 'ECG report (last month)', lines: ['Sinus rhythm, rate 82', 'No acute ST changes', 'Reported by: CHC Suryapet'], summary: 'ECG', findings: ['Sinus rhythm', 'No acute ST changes'] },
  },
  {
    booth: 'S', doctor: 'sharma', cluster: 'DIARRHOEA', urgency: 'PRIORITY', specialty: 'Paediatrics', status: 'IN_REVIEW', hour: 11, openedAfterMin: 2,
    patient: { name: 'Aradhya', age: 3, sex: 'FEMALE', phone: '9000000008', lang: 'te-IN' },
    said: [
      ['పాపకు రెండు రోజులుగా విరేచనాలు, రోజుకు ఆరేడు సార్లు.', 'My daughter has had loose motions for two days, six or seven times a day.'],
      ['నీళ్ళు తాగుతోంది, మూత్రం వస్తోంది.', 'She is drinking water and passing urine.'],
      ['మా వీధిలో ఇంకా ఇద్దరు పిల్లలకు ఇలాగే ఉంది.', 'Two more children on our street have the same.'],
    ],
    points: ['Loose motions for 2 days, 6–7 times a day', 'Drinking and passing urine', 'Two more children on the street have the same'],
    vitals: { pulse: 118, tempC: 37.4, weightKg: 12.5 },
    oneLine: '3-year-old girl with 2 days of watery diarrhoea, still drinking and passing urine; similar cases on her street.',
    highlights: [
      { severity: 'IMPORTANT', text: 'Similar illness in other children on the street (Chivvemla diarrhoea alert)', said: [2] },
      { severity: 'INFO', text: 'Drinking and passing urine', said: [1] },
    ],
    symptoms: [{ text: 'Loose motions 6–7 times a day for 2 days', said: [0] }, { text: 'Drinking and passing urine', said: [1] }],
    considerations: [{ category: 'Acute watery diarrhoea, some dehydration to be assessed', rationale: 'Frequent stools in a toddler; part of a local cluster.' }],
  },
  {
    booth: 'M', doctor: 'sharma', cluster: 'FEVER', urgency: 'ROUTINE', specialty: 'Paediatrics', status: 'IN_REVIEW', hour: 11.4, openedAfterMin: 5,
    patient: { name: 'Kiran Kumar', age: 9, sex: 'MALE', phone: '9000000009', lang: 'te-IN' },
    said: [
      ['బాబుకు మూడు రోజులుగా జ్వరం.', 'My son has had fever for three days.'],
      ['ఆడుకుంటున్నాడు, తింటున్నాడు కానీ తక్కువ.', 'He is playing and eating, but less.'],
    ],
    points: ['Fever for 3 days', 'Playing, eating a little less'],
    vitals: { pulse: 110, tempC: 38.3, weightKg: 26 },
    oneLine: '9-year-old boy with 3 days of fever, active and eating a little less.',
    highlights: [{ severity: 'INFO', text: 'Temperature 100.9 °F, active child', vitals: true }],
    symptoms: [{ text: 'Fever for 3 days', said: [0] }, { text: 'Active, eating less', said: [1] }],
    considerations: [{ category: 'Viral fever', rationale: 'Active child, short fever.' }],
  },
  {
    booth: 'W', doctor: 'begum', cluster: 'RASH', urgency: 'ROUTINE', specialty: 'Dermatology', status: 'IN_REVIEW', hour: 12, openedAfterMin: 7,
    patient: { name: 'Fatima Bee', age: 27, sex: 'FEMALE', phone: '9000000010', lang: 'ur-IN', history: [{ type: 'ALLERGY', value: 'No known allergies' }] },
    said: [
      ['ایک ہفتے سے بازوؤں پر خارش والے دانے ہیں۔', 'For a week I have itchy bumps on my arms.'],
      ['نیا صابن استعمال کیا تھا۔', 'I had started a new soap.'],
      ['بخار نہیں ہے۔', 'No fever.'],
    ],
    points: ['Itchy rash on both arms for a week', 'Started a new soap before it began', 'No fever'],
    vitals: { bpSys: 112, bpDia: 72, pulse: 76, tempC: 36.8 },
    oneLine: '27-year-old woman with a week of itchy rash on both arms after starting a new soap; no fever.',
    highlights: [{ severity: 'INFO', text: 'Rash began after a new soap', said: [1] }],
    symptoms: [{ text: 'Itchy rash on both arms for a week', said: [0] }, { text: 'No fever', said: [2] }],
    allergies: [{ text: 'No known allergies', said: [2] }],
    considerations: [{ category: 'Contact dermatitis', rationale: 'Rash in exposed areas after a new soap.' }],
  },
];

async function activeCases(w: WorldInput, now: number, radarRows: RadarRow[]): Promise<number> {
  for (const a of ACTIVE) {
    const b = w.booths[a.booth];
    const doctorId = w.doctors[a.doctor];
    const at = dayAt(now, 0, a.hour); // case submitted today
    const t = at.getTime();
    const patient = await prisma.patient.create({
      data: {
        name: a.patient.name, age: a.patient.age, sex: a.patient.sex, phone: a.patient.phone, preferredLanguage: a.patient.lang,
        village: b.block ?? b.district, district: b.district, state: b.state,
        history: { create: (a.patient.history ?? []).map((h) => ({ ...h, status: 'ACTIVE' as const, source: 'PATIENT_STATEMENT' as const, confirmedByPatient: true })) },
      },
      include: { history: true },
    });
    const session = await prisma.boothSession.create({
      data: {
        boothId: b.id, patientId: patient.id, operatorId: w.operators[a.booth], language: a.patient.lang, state: 'WAITING_FOR_DOCTOR',
        startedAt: new Date(t - 14 * MIN),
      },
    });
    await prisma.consent.createMany({
      data: (['DATA', 'SHARE_DOCTOR', 'CALLS', 'RADAR'] as const).map((type) => ({
        patientId: patient.id, sessionId: session.id, type, granted: true, language: a.patient.lang, textVersion: `consent.${type}.v1`,
        capturedVia: 'VOICE' as const, createdAt: new Date(t - 13 * MIN),
      })),
    });
    const utt: { id: string }[] = [];
    for (const [i, [orig, en]] of a.said.entries()) {
      utt.push(await prisma.utterance.create({
        data: { sessionId: session.id, speaker: 'PATIENT', language: a.patient.lang, textOriginal: orig, textEn: en, sttConfidence: 0.9, createdAt: new Date(t - (11 - i) * MIN) },
      }));
    }
    const vit = await prisma.vitals.create({ data: { sessionId: session.id, ...a.vitals, source: 'MANUAL', capturedAt: new Date(t - 5 * MIN) } });
    const report = a.report
      ? await prisma.reportDoc.create({
          data: {
            sessionId: session.id, patientId: patient.id, fileUrl: svgUrl(a.report.title, `${a.patient.name} · DEMO REPORT`, a.report.lines), docType: 'LAB',
            ocrText: a.report.lines.join('. '), aiSummary: { title: a.report.summary, findings: a.report.findings }, reportDate: new Date(t - 30 * DAY), uploadedAt: new Date(t - 4 * MIN),
          },
        })
      : null;

    const said = (ix: number[]): Cite[] => ix.map((i) => ({ kind: 'patient_statement', ref: utt[i]!.id, label: 'Patient said' }));
    const cV: Cite = { kind: 'vitals', ref: vit.id, label: 'Booth vitals' };
    const cR: Cite[] = report ? [{ kind: 'report', ref: report.id, label: a.report!.title }] : [];
    const vitalsText = [
      a.vitals.bpSys && a.vitals.bpDia ? `BP ${a.vitals.bpSys}/${a.vitals.bpDia}` : null,
      a.vitals.pulse ? `pulse ${a.vitals.pulse}` : null,
      a.vitals.spo2 ? `SpO₂ ${a.vitals.spo2}%` : null,
      a.vitals.tempC ? `${cToF(a.vitals.tempC)} °F` : null,
      a.vitals.weightKg ? `${a.vitals.weightKg} kg` : null,
    ].filter(Boolean).join(' · ');
    const historyFacts = patient.history
      .filter((h) => h.type === 'CONDITION')
      .map((h) => ({ text: h.value, citations: [{ kind: 'history' as const, ref: h.id, label: 'History item' }] }));

    const pkg = {
      oneLine: a.oneLine,
      highlights: a.highlights.map((h) => ({
        severity: h.severity, text: h.text,
        citations: [...said(h.said ?? []), ...(h.vitals ? [cV] : []), ...(h.report ? cR : [])],
      })),
      sections: {
        symptoms: a.symptoms.map((s) => ({ text: s.text, citations: said(s.said) })),
        history: historyFacts,
        medicines: (a.medicines ?? []).map((s) => ({ text: s.text, citations: said(s.said) })),
        allergies: (a.allergies ?? []).map((s) => ({ text: s.text, citations: said(s.said) })),
        vitals: vitalsText ? [{ text: vitalsText, citations: [cV] }] : [],
        reports: report ? [{ text: a.report!.findings.join(', '), citations: cR }] : [],
      },
      specialty: { name: a.specialty, confidence: 0.8 },
    };

    // The patient's confirmed points (structured intake): the doctor sees these first.
    await prisma.boothSession.update({
      where: { id: session.id },
      data: {
        context: {
          identify: { phone: a.patient.phone, name: a.patient.name, age: a.patient.age, sex: a.patient.sex, forWhom: 'SELF' },
          intake: {
            storyEn: a.said.map(([, en]) => en).join(' '), storyUtteranceId: utt[0]!.id, history: [], medicines: [], allergies: [],
            points: a.points, source: 'agent', confirmed: true, corrections: 0, repeats: 0,
          },
        },
      },
    });

    const assignedAt = new Date(t + 20_000);
    const openedAt = new Date(Math.min(now - MIN, assignedAt.getTime() + a.openedAfterMin * MIN));
    const c = await prisma.case.create({
      data: {
        sessionId: session.id, patientId: patient.id, chiefComplaintEn: a.symptoms[0]!.text, chiefComplaintOriginal: a.said[0]![0],
        symptomJson: { demo: true }, package: pkg, considerations: { label: 'AI-generated considerations, not a diagnosis', items: a.considerations },
        specialtyRequired: a.specialty, urgency: a.urgency, status: a.status, assignedDoctorId: doctorId, consultMode: 'ASYNC', isFirstConsult: true,
        assignedAt, openedAt, slaDueAt: new Date(assignedAt.getTime() + slaMinutes() * MIN), createdAt: at,
      },
    });
    // R11: time-bound access for the assigned doctor.
    await prisma.accessGrant.create({ data: { caseId: c.id, doctorId, grantedAt: assignedAt, expiresAt: new Date(assignedAt.getTime() + 24 * HOUR), reason: 'assignment' } });
    if (a.draft) {
      // A draft prescription (not signed: nothing reaches the patient yet, R4). First async consult: LIST_O only (R10).
      await prisma.prescription.create({
        data: {
          caseId: c.id, doctorId, status: 'DRAFT', provisionalDiagnosis: 'Acute febrile illness; dengue to be excluded',
          adviceEn: 'Fluids and rest. Platelet count at the PHC today. Come back at once if there is bleeding or severe stomach pain.',
          followUpDays: 3, dangerSigns: ['Bleeding from gums or nose', 'Severe stomach pain', 'Vomiting again and again'],
          dictationText: 'Paracetamol 650 one tablet three times a day after food for three days. ORS through the day. Platelet count today. Review in three days.',
          items: { create: a.draft.map((m) => ({ medicineGeneric: m.generic, medicineBrand: m.brand ?? null, strength: m.strength ?? null, form: m.form, dose: m.dose, frequency: m.frequency, timing: m.timing, durationDays: m.days, instructionsEn: m.en, instructionsPatient: m.te, allowedAlternatives: m.alternatives ?? [], category: m.category, confirmedByDoctor: false })) },
        },
      });
    }
    if (a.qa) {
      // The doctor asked; the case data has no answer, so the AI said "Not available" (R8) and the
      // question is waiting for the patient's call.
      await prisma.caseQA.create({
        data: { caseId: c.id, question: a.qa.q, questionLang: 'en-IN', questionEn: a.qa.q, answeredBy: 'AI', answer: 'Not available', answerEn: 'Not available', available: false, citations: [], createdAt: new Date(Math.min(now - MIN, openedAt.getTime() + 2 * MIN)), answeredAt: new Date(Math.min(now - MIN, openedAt.getTime() + 2 * MIN)) },
      });
    }
    radarRows.push({ booth: a.booth, cluster: a.cluster, age: a.patient.age, sex: a.patient.sex, at });
  }
  return ACTIVE.length;
}
