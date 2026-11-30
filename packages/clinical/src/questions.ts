import ABDOMINAL from '../data/questions/ABDOMINAL.json' with { type: 'json' };
import ACID_REFLUX from '../data/questions/ACID_REFLUX.json' with { type: 'json' };
import CARDIAC from '../data/questions/CARDIAC.json' with { type: 'json' };
import DIABETES from '../data/questions/DIABETES.json' with { type: 'json' };
import ENT from '../data/questions/ENT.json' with { type: 'json' };
import EYE from '../data/questions/EYE.json' with { type: 'json' };
import FEVER_INFECTION from '../data/questions/FEVER_INFECTION.json' with { type: 'json' };
import FEVER_WARNING from '../data/questions/FEVER_WARNING.json' with { type: 'json' };
import GENERAL from '../data/questions/GENERAL.json' with { type: 'json' };
import JOINT from '../data/questions/JOINT.json' with { type: 'json' };
import MUSCULOSKELETAL from '../data/questions/MUSCULOSKELETAL.json' with { type: 'json' };
import NEUROLOGICAL from '../data/questions/NEUROLOGICAL.json' with { type: 'json' };
import RESPIRATORY from '../data/questions/RESPIRATORY.json' with { type: 'json' };
import SKIN from '../data/questions/SKIN.json' with { type: 'json' };
import URINARY from '../data/questions/URINARY.json' with { type: 'json' };

export type AnswerType = 'YES_NO' | 'NUMBER' | 'CHOICE' | 'TEXT';

export type QuestionItem = {
  id: string;
  textEn: string;
  answerType: AnswerType;
  historyKey?: string;
  priority: number;
  choices?: string[];
  /** Only ask when the patient's sex matches (prevents "are you pregnant?" to males). */
  requiresSex?: 'MALE' | 'FEMALE';
  /** Inclusive age guard. Keeps gynae / paediatric specifics out of the wrong flow. */
  ageMin?: number;
  ageMax?: number;
  /**
   * Only ask after a specific question has been asked AND answered YES. Used for
   * chained follow-ups ("which medicine?" after "allergic to any medicine?").
   */
  asksAfter?: string;
};

export type PatientContext = {
  sex?: 'MALE' | 'FEMALE' | 'OTHER';
  age?: number;
  /** Ids the patient has answered YES to (for `asksAfter` chains). */
  yesAnswers?: string[];
};

/** Guard that applies on EVERY question before it can be offered. */
export function isApplicable(
  q: QuestionItem,
  patient: PatientContext | undefined,
): boolean {
  // Unknown sex/age always passes (never hide a question on missing data). OTHER is not excluded from
  // FEMALE-only questions (they may be pregnant); only the opposite binary sex is.
  if (q.requiresSex === 'FEMALE' && patient?.sex === 'MALE') return false;
  if (q.requiresSex === 'MALE' && patient?.sex === 'FEMALE') return false;
  if (q.ageMin !== undefined && patient?.age !== undefined && patient.age < q.ageMin) return false;
  if (q.ageMax !== undefined && patient?.age !== undefined && patient.age > q.ageMax) return false;
  if (q.asksAfter && !(patient?.yesAnswers ?? []).includes(q.asksAfter)) return false;
  return true;
}

type Bank = { category: string; version: string; questions: QuestionItem[] };

export const BANKS: Record<string, Bank> = {
  ABDOMINAL: ABDOMINAL as unknown as Bank,
  ACID_REFLUX: ACID_REFLUX as unknown as Bank,
  CARDIAC: CARDIAC as unknown as Bank,
  DIABETES: DIABETES as unknown as Bank,
  ENT: ENT as unknown as Bank,
  EYE: EYE as unknown as Bank,
  FEVER_INFECTION: FEVER_INFECTION as unknown as Bank,
  FEVER_WARNING: FEVER_WARNING as unknown as Bank,
  GENERAL: GENERAL as unknown as Bank,
  JOINT: JOINT as unknown as Bank,
  MUSCULOSKELETAL: MUSCULOSKELETAL as unknown as Bank,
  NEUROLOGICAL: NEUROLOGICAL as unknown as Bank,
  RESPIRATORY: RESPIRATORY as unknown as Bank,
  SKIN: SKIN as unknown as Bank,
  URINARY: URINARY as unknown as Bank,
};

export const KNOWN_CATEGORIES = Object.keys(BANKS);

export type HistoryLite = {
  key: string;
  recordedAt: Date;
  status: 'ACTIVE' | 'PAST' | 'UNKNOWN';
};

export type PlannedQuestion = {
  id: string;
  textEn: string;
  answerType: AnswerType;
  choices?: string[];
  historyKey?: string;
  confirmOnly?: boolean;
  category?: string;
  source?: 'bank' | 'generated';
  rationale?: string;
};

/** 30.5 days per month is close enough for history-decay logic. */
const MS_PER_MONTH = 30.5 * 24 * 60 * 60 * 1000;
const monthsSince = (recordedAt: Date, now: Date) =>
  (now.getTime() - recordedAt.getTime()) / MS_PER_MONTH;

/** Return (id, category) for every known bank question, useful for the LLM planner prompt. */
export function flattenBanks(
  categories?: string[],
  patient?: PatientContext,
): Array<QuestionItem & { category: string }> {
  const chosen = categories && categories.length ? categories : KNOWN_CATEGORIES;
  const seen = new Set<string>();
  const out: Array<QuestionItem & { category: string }> = [];
  for (const cat of chosen) {
    const bank = BANKS[cat];
    if (!bank) continue;
    for (const q of bank.questions) {
      if (seen.has(q.id)) continue;
      if (!isApplicable(q, patient)) continue;
      seen.add(q.id);
      out.push({ ...q, category: cat });
    }
  }
  return out;
}

/**
 * Round-robin across input categories so every category contributes before any repeats.
 * Within a category, items are ordered by priority ascending.
 */
function interleave(categories: string[]): Array<QuestionItem & { category: string }> {
  const per = categories
    .filter((c) => BANKS[c])
    .map((c) => ({
      cat: c,
      items: [...BANKS[c]!.questions].sort((a, b) => a.priority - b.priority),
    }));
  const out: Array<QuestionItem & { category: string }> = [];
  let i = 0;
  while (per.some((p) => i < p.items.length)) {
    for (const p of per) {
      const q = p.items[i];
      if (q) out.push({ ...q, category: p.cat });
    }
    i++;
  }
  return out;
}

/**
 * Deterministic planner. Falls back to this when the LLM planner is unavailable
 * (no key, mock mode) or when its output cannot be validated.
 */
export function nextQuestion(args: {
  categories: string[];
  asked: string[];
  history: HistoryLite[];
  maxQuestions: number;
  historySkipMonths: number;
  patient?: PatientContext;
  now?: Date;
}): PlannedQuestion | null {
  if (args.asked.length >= args.maxQuestions) return null;

  const cats = args.categories.includes('GENERAL') ? args.categories : [...args.categories, 'GENERAL'];
  const ordered = interleave(cats);

  const seen = new Set<string>();
  const dedup: Array<QuestionItem & { category: string }> = [];
  for (const q of ordered) {
    if (seen.has(q.id)) continue;
    if (!isApplicable(q, args.patient)) continue;
    seen.add(q.id);
    dedup.push(q);
  }

  const asked = new Set(args.asked);
  const now = args.now ?? new Date();

  for (const q of dedup) {
    if (asked.has(q.id)) continue;

    if (q.historyKey) {
      const match = args.history.find((h) => h.key === q.historyKey);
      if (match) {
        const months = monthsSince(match.recordedAt, now);
        if (months < args.historySkipMonths) continue;
        const value = q.historyKey.split(':').slice(1).join(':') || q.historyKey;
        return {
          id: q.id,
          textEn: `Earlier you said ${value}. Is that still true?`,
          answerType: 'YES_NO',
          historyKey: q.historyKey,
          confirmOnly: true,
          category: q.category,
          source: 'bank',
        };
      }
    }

    return {
      id: q.id,
      textEn: q.textEn,
      answerType: q.answerType,
      ...(q.choices ? { choices: q.choices } : {}),
      ...(q.historyKey ? { historyKey: q.historyKey } : {}),
      category: q.category,
      source: 'bank',
    };
  }

  return null;
}
