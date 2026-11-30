import { z } from 'zod';
import { SymptomSchema } from '@nuskha/contracts';
import {
  BANKS,
  flattenBanks,
  isApplicable,
  nextQuestion,
  type HistoryLite,
  type PatientContext,
  type PlannedQuestion,
  type QuestionItem,
} from '@nuskha/clinical';
import { providers, KeyNotSetError } from '@nuskha/providers';

/**
 * Structured intake: the patient tells their whole story in one go, and this agent turns it into
 * (a) the structured symptom summary the doctor sees, (b) a short plain read-back for the patient,
 * and (c) at most a few follow-up questions, only for details that genuinely matter.
 *
 * It replaces the turn-by-turn question planner for the booth: one LLM call per story instead of
 * one (or more) per question.
 */
const SYSTEM = [
  '#agent:structured-intake',
  'A rural patient at a health booth has described their health problem in their own words',
  '(already translated to English). Turn it into a structured record for a government doctor.',
  '',
  'EXTRACT (only what the patient actually said; never guess, never add symptoms):',
  '- symptoms: [{ name, site, duration, severity, onset, pattern }]. Simple names ("chest burning").',
  '  Keep durations exactly as said ("3 days"). Use null for anything not mentioned.',
  '- associated: other complaints mentioned in passing. negatives: things the patient said they do NOT have.',
  '- history: long-term illnesses they mentioned (e.g. "diabetes", "high BP").',
  '- medicines: medicines they said they take, as said (e.g. "Pan 40", "BP tablet").',
  '- allergies: allergies they mentioned. Use [] if none were mentioned.',
  '',
  'POINTS (points): the patient will check these on screen, and the doctor reads them first.',
  'Write 3–8 short bullet points in plain English, ONE fact each, at most 12 words, no full stops.',
  'Order: main problem and since when; where and how it behaves; other problems; things they said',
  'they do NOT have; long-term illnesses; medicines (names as said); allergies. Include what they said',
  'in answer to earlier questions or corrections. Restate facts compactly, do not copy whole sentences.',
  'Only facts the patient said: never a point like "No allergies mentioned" or "Not known".',
  'Name a long-term illness by its common name with the patient\'s own word in brackets, e.g.',
  '"Diabetes (sugar) for 5 years", "High BP (pressure)", so it translates correctly.',
  'Example: ["Chest burning for about 3 days", "Worse after eating and when lying down at night",',
  '  "No fever", "Takes Pan 40 sometimes", "Diabetes (sugar) for 5 years, takes metformin", "No allergies"]',
  'Never add a diagnosis, a cause, advice or reassurance. Only what the patient said.',
  '',
  'ACKNOWLEDGEMENT (acknowledgementEn): the patient has just shared something personal. Before any',
  'question, reply like a kind health worker: 1–2 short spoken sentences, "you" form, that thank them',
  'and repeat the MAIN problem back in their own terms, so they feel heard. Example: "Thank you for',
  'telling me. Burning in your upper stomach for four days, worse after meals and at night, that must',
  'be uncomfortable." Never name a cause or diagnosis, never give advice, never reassure ("don\'t worry",',
  '"it is nothing serious", "you are fine" are forbidden). No question in this field.',
  '',
  'FOLLOW-UPS (followUps): like a good doctor taking a history, ask the 1–3 MOST IMPORTANT questions',
  'about what the patient actually told you: a detail a doctor needs that is MISSING from the story,',
  'e.g. how bad it is, whether it is constant or comes and goes, or one specific safety detail (e.g.',
  'whether chest pain spreads to the arm or jaw; for a child with fever, whether the child is drowsy).',
  'Order them most important first. Never more than `maxFollowUps`; this is a short conversation, not',
  'an interrogation. Ask 0 only if the story already answers everything important.',
  'Before adding a question, check the story: if it already says the answer (even roughly, e.g. "took',
  'it twice", "eating less"), do NOT ask it. Never ask about allergies, past illnesses or medicines',
  'unless the patient raised them and a key detail is missing. Never fish for unrelated new symptoms.',
  'Never ask about pregnancy or periods unless `patient.sex` is FEMALE. If the story is about someone',
  'else (e.g. "my son"), ask about that person ("Is he …?"), not the speaker. One simple, friendly',
  'spoken question each.',
  'Use a question from `bankQuestions` only when it asks exactly the missing detail (keep its id and',
  'text exactly, source="bank"). Otherwise write one yourself (source="generated", id starting "gen_").',
  'answerType is YES_NO, NUMBER, CHOICE or TEXT. CHOICE needs 2–5 simple options.',
  '',
  'OUTPUT one JSON object:',
  '{ acknowledgementEn, symptoms, associated, negatives, history, medicines, allergies, points,',
  '  followUps: [{ source, id, textEn, answerType, choices, reason }] }',
].join('\n');

const FollowUpOut = z.object({
  source: z.enum(['bank', 'generated']),
  id: z.string().min(1),
  textEn: z.string().min(1),
  answerType: z.enum(['YES_NO', 'NUMBER', 'CHOICE', 'TEXT']),
  choices: z.array(z.string()).nullish(),
  reason: z.string().optional().default(''),
});

export const StructuredIntakeOut = z.object({
  symptoms: z.array(SymptomSchema),
  associated: z.array(z.string()).default([]),
  negatives: z.array(z.string()).default([]),
  history: z.array(z.string()).default([]),
  medicines: z.array(z.string()).default([]),
  allergies: z.array(z.string()).default([]),
  points: z.array(z.string()).default([]),
  acknowledgementEn: z.string().default(''),
  followUps: z.array(FollowUpOut).default([]),
});
export type StructuredIntakeOut = z.infer<typeof StructuredIntakeOut>;

export type StructuredIntakeInput = {
  /** Everything the patient has said so far, in English. */
  narrativeEn: string;
  patient?: PatientContext;
  /** Categories already known (e.g. from an earlier pass). Used to offer bank questions. */
  categories?: string[];
  history?: HistoryLite[];
  /** Ids already asked; never asked again. */
  asked?: string[];
  /** 0 on the final pass: extract and summarise only. */
  maxFollowUps: number;
};

export type StructuredIntake = {
  symptomJson: { symptoms: StructuredIntakeOut['symptoms']; associated: string[]; negatives: string[] };
  history: string[];
  medicines: string[];
  allergies: string[];
  /** Short patient-facing bullet points: confirmed by the patient, then shown first to the doctor. */
  points: string[];
  /** A short, warm reply to the story ("Thank you for telling me. …"); '' when unsafe or missing. */
  acknowledgementEn: string;
  followUps: PlannedQuestion[];
  /** 'agent' when the LLM answered; 'fallback' when it was unavailable. */
  source: 'agent' | 'fallback';
};

function lookupBank(id: string): (QuestionItem & { category: string }) | null {
  for (const [category, bank] of Object.entries(BANKS)) {
    const q = bank.questions.find((it) => it.id === id);
    if (q) return { ...q, category };
  }
  return null;
}

/**
 * Keep only follow-ups we can safely ask: known bank ids that suit this patient, or generated
 * questions; never a repeat, never more than the budget.
 */
export function sanitiseFollowUps(
  raw: StructuredIntakeOut['followUps'],
  opts: { max: number; asked?: string[]; patient?: PatientContext },
): PlannedQuestion[] {
  const seen = new Set(opts.asked ?? []);
  const seenText = new Set<string>();
  const out: PlannedQuestion[] = [];
  for (const f of raw) {
    if (out.length >= opts.max) break;
    const textKey = f.textEn.trim().toLowerCase();
    if (seenText.has(textKey)) continue;
    if (f.source === 'bank') {
      const q = lookupBank(f.id);
      if (!q || seen.has(q.id) || !isApplicable(q, opts.patient)) continue;
      seen.add(q.id);
      seenText.add(textKey);
      out.push({
        id: q.id,
        textEn: q.textEn,
        answerType: q.answerType,
        ...(q.choices ? { choices: q.choices } : {}),
        ...(q.historyKey ? { historyKey: q.historyKey } : {}),
        category: q.category,
        source: 'bank',
      });
      continue;
    }
    const id = f.id.startsWith('gen_') ? f.id : `gen_${f.id}`;
    if (seen.has(id)) continue;
    if (f.answerType === 'CHOICE' && !(f.choices && f.choices.length >= 2)) continue;
    seen.add(id);
    seenText.add(textKey);
    out.push({
      id,
      textEn: f.textEn.trim(),
      answerType: f.answerType,
      ...(f.choices ? { choices: f.choices } : {}),
      category: 'GENERAL',
      source: 'generated',
      ...(f.reason ? { rationale: f.reason } : {}),
    });
  }
  return out;
}

/**
 * R1 guard on the warm reply: it must not reassure, diagnose or advise, and must not ask anything
 * (questions come from followUps). Anything doubtful is dropped; the booth then says a plain thank-you.
 */
export function safeAcknowledgement(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ');
  if (!t || t.length > 300 || t.includes('?')) return '';
  const unsafe =
    /\b(don'?t worry|do not worry|nothing serious|not serious|you('| a)re (fine|okay|ok|normal)|it'?s (fine|normal|nothing)|no need|should (take|try|avoid|see)|probably|likely|might be|could be|sounds like|seems like|diagnos|infection|acidity|gastritis|ulcer|heart attack|reflux)\b/i;
  return unsafe.test(t) ? '' : t;
}

/** Trim, drop empties and duplicates, cap the list so the screen stays readable. */
export function cleanPoints(points: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of points) {
    const p = raw.trim().replace(/[.\s]+$/, '');
    const key = p.toLowerCase();
    if (!p || seen.has(key)) continue;
    seen.add(key);
    out.push(p);
    if (out.length >= 10) break;
  }
  return out;
}

/** No LLM: one point per sentence of what the patient said (story, answers, corrections). */
function fallbackPoints(narrativeEn: string): string[] {
  return cleanPoints(
    narrativeEn
      .replace(/Asked: [^\n]*?Patient answered: /g, '')
      .replace(/Correction from the patient: /g, '')
      .split(/[\n.!?|]+/),
  );
}

/** Without an LLM: no extraction, read the patient's words back, ask at most the top bank questions. */
function fallback(input: StructuredIntakeInput): StructuredIntake {
  const followUps: PlannedQuestion[] = [];
  const asked = [...(input.asked ?? [])];
  for (let i = 0; i < Math.min(input.maxFollowUps, 2); i++) {
    const q = nextQuestion({
      categories: input.categories?.length ? input.categories : ['GENERAL'],
      asked,
      history: input.history ?? [],
      maxQuestions: asked.length + 1,
      historySkipMonths: Number(process.env.HISTORY_SKIP_MONTHS ?? '12'),
      ...(input.patient ? { patient: input.patient } : {}),
    });
    if (!q) break;
    followUps.push(q);
    asked.push(q.id);
  }
  return {
    symptomJson: { symptoms: [], associated: [], negatives: [] },
    history: [],
    medicines: [],
    allergies: [],
    points: fallbackPoints(input.narrativeEn),
    acknowledgementEn: '',
    followUps,
    source: 'fallback',
  };
}

/** One call: structured record + read-back + the few follow-ups that matter. */
export async function runStructuredIntake(input: StructuredIntakeInput): Promise<StructuredIntake> {
  const bankQuestions =
    input.maxFollowUps > 0
      ? flattenBanks([...new Set([...(input.categories ?? []), 'GENERAL'])], input.patient)
          .filter((q) => !(input.asked ?? []).includes(q.id))
          .sort((a, b) => a.priority - b.priority)
          .slice(0, 40)
          .map((q) => ({
            id: q.id,
            category: q.category,
            textEn: q.textEn,
            answerType: q.answerType,
            ...(q.choices ? { choices: q.choices } : {}),
          }))
      : [];

  let out: StructuredIntakeOut;
  try {
    out = await providers.llm().json({
      tier: 'fast',
      effort: 'low', // plain extraction: low effort cuts ~15 s of "thinking" off the booth wait
      system: SYSTEM,
      user: JSON.stringify({
        narrativeEn: input.narrativeEn,
        patient: input.patient ? { sex: input.patient.sex ?? null, age: input.patient.age ?? null } : null,
        maxFollowUps: input.maxFollowUps,
        alreadyAsked: input.asked ?? [],
        bankQuestions,
      }),
      schema: StructuredIntakeOut,
    });
  } catch (e) {
    if (!(e instanceof KeyNotSetError)) {
      console.warn('[structured-intake] LLM failed, using fallback:', (e as Error).message);
    }
    return fallback(input);
  }

  return {
    symptomJson: { symptoms: out.symptoms, associated: out.associated, negatives: out.negatives },
    history: out.history,
    medicines: out.medicines,
    allergies: out.allergies,
    points: cleanPoints(out.points),
    acknowledgementEn: safeAcknowledgement(out.acknowledgementEn),
    followUps: sanitiseFollowUps(out.followUps, {
      max: input.maxFollowUps,
      ...(input.asked ? { asked: input.asked } : {}),
      ...(input.patient ? { patient: input.patient } : {}),
    }),
    source: 'agent',
  };
}

/** The single, detailed opening question the booth asks before the patient speaks. */
export const STRUCTURED_INTAKE_OPENING_EN =
  'Please tell me about your health problem in your own words, all in one go. ' +
  'Say what is troubling you, where in the body, and since when. ' +
  'Say if it is getting better or worse, and what makes it better or worse. ' +
  'Tell me about any other problems you have noticed, any long-term illness, ' +
  'the medicines you take, and any allergies. Take your time and speak clearly.';
