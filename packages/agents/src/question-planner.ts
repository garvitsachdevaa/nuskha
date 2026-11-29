import { z } from 'zod';
import {
  BANKS,
  flattenBanks,
  nextQuestion,
  fitsPatient,
  type HistoryLite,
  type PatientLite,
  type PlannedQuestion,
  type QuestionItem,
} from '@nuskha/clinical';
import { providers, KeyNotSetError } from '@nuskha/providers';

const SYSTEM = [
  '#agent:question-planner',
  'You plan the next adaptive follow-up question for a rural patient at a health booth.',
  '',
  'RULES:',
  '1. Prefer a bank question over generating one. Only generate when NO bank question covers something the patient specifically mentioned.',
  '2. Ask exactly ONE question. Simple spoken language. Address the patient as "you".',
  '3. Never ask for a diagnosis, lab name, or medical term. Never prescribe. Never reassure.',
  '4. Never repeat an id in "asked".',
  '5. If you generate a question, prefix the id with "gen_" and use kebab-case.',
  '6. answerType must be YES_NO, NUMBER, CHOICE, or TEXT. CHOICE needs 2–5 simple options.',
  '7. If nothing useful is left to ask, set id to "__none__".',
  '8. Never ask about pregnancy unless patient.sex is FEMALE or OTHER (or unknown) and age is 12–50 (or unknown).',
  '',
  'OUTPUT: ONE JSON object: { source: "bank"|"generated", id, textEn, answerType, choices: string[]|null, category, rationale }',
].join('\n');

const PlannerOut = z.object({
  source: z.enum(['bank', 'generated']),
  id: z.string().min(1),
  textEn: z.string(),
  answerType: z.enum(['YES_NO', 'NUMBER', 'CHOICE', 'TEXT']),
  choices: z.array(z.string()).nullable().optional(),
  category: z.string(),
  rationale: z.string().optional().default(''),
});

type PlannerOut = z.infer<typeof PlannerOut>;

export type PlanInput = {
  symptomsEn: string;
  categories: string[];
  asked: string[];
  history: HistoryLite[];
  flags?: { ruleId: string; label: string }[];
  maxQuestions: number;
  historySkipMonths: number;
  now?: Date;
  patient?: PatientLite;
};

const PREGNANCY_AUDIENCE = { sex: 'FEMALE', minAge: 12, maxAge: 50 } as const;

const MS_PER_MONTH = 30.5 * 24 * 60 * 60 * 1000;
const monthsSince = (recordedAt: Date, now: Date) =>
  (now.getTime() - recordedAt.getTime()) / MS_PER_MONTH;

/** Build the bank candidate list the LLM gets to pick from: drops already-asked + recent-history items. */
function candidateBankQuestions(input: PlanInput): Array<QuestionItem & { category: string }> {
  const cats = input.categories.includes('GENERAL')
    ? input.categories
    : [...input.categories, 'GENERAL'];
  const flat = flattenBanks(cats);
  const asked = new Set(input.asked);
  const now = input.now ?? new Date();

  return flat.filter((q) => {
    if (!fitsPatient(q, input.patient ?? {})) return false;
    if (asked.has(q.id)) return false;
    if (!q.historyKey) return true;
    const match = input.history.find((h) => h.key === q.historyKey);
    if (!match) return true;
    return monthsSince(match.recordedAt, now) >= input.historySkipMonths;
  });
}

/** If the LLM picked a bank id with an old-history key, rewrite as a confirmOnly prompt. */
function applyHistoryRewrite(
  picked: QuestionItem & { category: string },
  input: PlanInput,
): PlannedQuestion {
  if (picked.historyKey) {
    const match = input.history.find((h) => h.key === picked.historyKey);
    const now = input.now ?? new Date();
    if (match && monthsSince(match.recordedAt, now) >= input.historySkipMonths) {
      const value = picked.historyKey.split(':').slice(1).join(':') || picked.historyKey;
      return {
        id: picked.id,
        textEn: `Earlier you said ${value}. Is that still true?`,
        answerType: 'YES_NO',
        historyKey: picked.historyKey,
        confirmOnly: true,
        category: picked.category,
        source: 'bank',
      };
    }
  }
  return {
    id: picked.id,
    textEn: picked.textEn,
    answerType: picked.answerType,
    ...(picked.choices ? { choices: picked.choices } : {}),
    ...(picked.historyKey ? { historyKey: picked.historyKey } : {}),
    category: picked.category,
    source: 'bank',
  };
}

function lookupBankById(id: string): (QuestionItem & { category: string }) | null {
  for (const [cat, bank] of Object.entries(BANKS)) {
    const q = bank.questions.find((it) => it.id === id);
    if (q) return { ...q, category: cat };
  }
  return null;
}

/**
 * Plan the next question using the LLM (rank-then-generate), falling back to the deterministic
 * planner on any failure or when the LLM has no key.
 *
 * The LLM sees the pre-filtered candidate list (recent-history matches already dropped), the
 * patient's symptoms, categories, red-flag matches and historyKeys, then either picks a bank id
 * or proposes a fresh question. Bank picks keep the canonical textEn so TTS cache can still hit.
 * Generated questions bypass the cache (one extra TTS roundtrip) but cover gaps the banks miss.
 */
export async function planNextQuestion(input: PlanInput): Promise<PlannedQuestion | null> {
  if (input.asked.length >= input.maxQuestions) return null;

  const candidates = candidateBankQuestions(input);
  const fallback = () =>
    nextQuestion({
      categories: input.categories,
      asked: input.asked,
      history: input.history,
      maxQuestions: input.maxQuestions,
      historySkipMonths: input.historySkipMonths,
      ...(input.now ? { now: input.now } : {}),
      ...(input.patient ? { patient: input.patient } : {}),
    });

  let out: PlannerOut;
  try {
    out = await providers.llm().json({
      tier: 'fast',
      system: SYSTEM,
      user: JSON.stringify({
        symptomsEn: input.symptomsEn,
        categories: input.categories,
        asked: input.asked,
        flags: input.flags ?? [],
        patient: input.patient ?? {},
        historyKeys: input.history.map((h) => ({
          key: h.key,
          status: h.status,
          ageMonths: Math.round(
            monthsSince(h.recordedAt, input.now ?? new Date()) * 10,
          ) / 10,
        })),
        availableQuestions: candidates.map((q) => ({
          id: q.id,
          category: q.category,
          textEn: q.textEn,
          answerType: q.answerType,
          priority: q.priority,
          ...(q.choices ? { choices: q.choices } : {}),
          ...(q.historyKey ? { historyKey: q.historyKey } : {}),
        })),
      }),
      schema: PlannerOut,
    });
  } catch (e) {
    if (e instanceof KeyNotSetError) return fallback();
    console.warn('[question-planner] LLM failed, using deterministic fallback:', (e as Error).message);
    return fallback();
  }

  if (out.id === '__none__') return null;

  if (out.source === 'bank') {
    const picked = lookupBankById(out.id);
    if (!picked) {
      console.warn(`[question-planner] LLM picked unknown bank id "${out.id}"; falling back.`);
      return fallback();
    }
    if (input.asked.includes(out.id)) {
      console.warn(`[question-planner] LLM picked already-asked id "${out.id}"; falling back.`);
      return fallback();
    }
    if (!fitsPatient(picked, input.patient ?? {})) {
      console.warn(`[question-planner] LLM picked "${out.id}", not for this patient; falling back.`);
      return fallback();
    }
    return applyHistoryRewrite(picked, input);
  }

  // Generated questions get the same pregnancy guard as the bank (sex/age audience).
  if (/pregnan/i.test(out.textEn) && !fitsPatient({ audience: PREGNANCY_AUDIENCE }, input.patient ?? {})) {
    return fallback();
  }

  // generated: trust the LLM payload; surface it with source='generated' so the caller knows it skips TTS cache
  return {
    id: out.id.startsWith('gen_') ? out.id : `gen_${out.id}`,
    textEn: out.textEn,
    answerType: out.answerType,
    ...(out.choices ? { choices: out.choices } : {}),
    category: out.category,
    source: 'generated',
    rationale: out.rationale,
  };
}
