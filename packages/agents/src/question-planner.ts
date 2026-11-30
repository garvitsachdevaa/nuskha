import { z } from 'zod';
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

const SYSTEM = [
  '#agent:question-planner',
  'You plan the next adaptive follow-up question for a rural patient at a health booth.',
  '',
  'PATIENT CONTEXT comes in the input as `patient: { sex, age }`. Respect it strictly:',
  '- Never ask a question about pregnancy, menstruation, or gynaecology if sex is MALE.',
  '- Never ask a question with `requiresSex` that differs from the patient\'s sex.',
  '- Keep age in mind for childhood / elderly specifics.',
  '',
  'STOPPING EARLY — THIS IS IMPORTANT:',
  '- The input also carries `asked` (count of prior questions) and `budget` (max allowed).',
  '- Target 3–5 questions total for a typical visit. The patient is sick; do not drag it.',
  '- Once you have enough context to let the doctor triage (chief complaint + 1 red-flag-adjacent',
  '   question + 1 history question), RETURN `id: "__none__"`. The doctor fills the rest.',
  '- Never ask a question whose answer you can already infer. Never fish for symptoms the',
  '   patient has not mentioned when the current picture is already clear enough.',
  '- If `asked` is at or above `budget` - 1, return `__none__` unless the next question is',
  '   genuinely critical (e.g. missed red flag).',
  '',
  'BANK vs GENERATED:',
  '1. Prefer a bank question from `availableQuestions` — it has been clinically reviewed.',
  '2. Only generate when NO bank question covers something the patient specifically mentioned OR',
  '   when a reasonable clinical follow-up to the patient\'s last answer is clearly needed.',
  '3. A generated question MUST be directly tied to something the patient said. Prefix id with "gen_".',
  '',
  'HARD RULES:',
  '- Ask exactly ONE question. Simple spoken language. Address the patient as "you".',
  '- Never ask for a diagnosis, lab name, or medical term. Never prescribe. Never reassure.',
  '- Never repeat an id in "asked".',
  '- Never pick an id that is NOT in `availableQuestions` unless source=generated.',
  '- answerType must be YES_NO, NUMBER, CHOICE, or TEXT. CHOICE needs 2–5 simple options.',
  '- When done (3–5 questions, or budget nearly exhausted), set id to "__none__".',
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
  patient?: PatientContext;
  maxQuestions: number;
  historySkipMonths: number;
  now?: Date;
};

/** Same guard as the bank's pregnancy questions, applied to generated questions. */
const PREGNANCY_GUARD: QuestionItem = { id: 'gen_pregnancy', textEn: '', answerType: 'YES_NO', priority: 0, requiresSex: 'FEMALE', ageMin: 12, ageMax: 55 };

const MS_PER_MONTH = 30.5 * 24 * 60 * 60 * 1000;
const monthsSince = (recordedAt: Date, now: Date) =>
  (now.getTime() - recordedAt.getTime()) / MS_PER_MONTH;

/** Build the bank candidate list the LLM gets to pick from: drops already-asked + recent-history items and sex/age-incompatible items. */
function candidateBankQuestions(input: PlanInput): Array<QuestionItem & { category: string }> {
  const cats = input.categories.includes('GENERAL')
    ? input.categories
    : [...input.categories, 'GENERAL'];
  const flat = flattenBanks(cats, input.patient);
  const asked = new Set(input.asked);
  const now = input.now ?? new Date();

  return flat.filter((q) => {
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
 * The LLM sees the pre-filtered candidate list (recent-history matches already dropped, and
 * sex/age-incompatible questions dropped), the patient's symptoms, categories, red-flag matches
 * and historyKeys, then either picks a bank id or proposes a fresh question. Bank picks keep the
 * canonical textEn so TTS cache can still hit. Generated questions bypass the cache but cover
 * gaps the banks miss.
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
      ...(input.patient ? { patient: input.patient } : {}),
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
        patient: input.patient ?? null,
        categories: input.categories,
        asked: input.asked,
        askedCount: input.asked.length,
        budget: input.maxQuestions,
        remaining: Math.max(0, input.maxQuestions - input.asked.length),
        flags: input.flags ?? [],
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
          ...(q.requiresSex ? { requiresSex: q.requiresSex } : {}),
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
    // Belt-and-braces: even if the LLM ignored the pre-filter, enforce sex/age guards here.
    if (!isApplicable(picked, input.patient)) {
      console.warn(`[question-planner] LLM picked a question incompatible with patient (${picked.id}); falling back.`);
      return fallback();
    }
    return applyHistoryRewrite(picked, input);
  }

  // Generated questions get the same pregnancy guard as the bank (sex/age guard).
  if (/pregnan/i.test(out.textEn) && !isApplicable(PREGNANCY_GUARD, input.patient)) {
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
