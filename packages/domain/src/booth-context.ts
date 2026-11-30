import type { SymptomJson } from '@nuskha/contracts';

/** The JSON stored in BoothSession.context. All fields optional during the flow. */
export type BoothContext = {
  symptomJson?: SymptomJson;
  categories?: string[]; // from considerations (internal, doctor-only in effect)
  askedQuestionIds: string[];
  pendingQuestion?: {
    id: string;
    textEn: string;
    answerType: string;
    confirmOnly?: boolean;
    historyKey?: string;
    choices?: string[];
    category?: string;
    source?: 'bank' | 'generated';
  };
  readBack?: {
    field: 'name' | 'age' | 'duration' | 'answer' | 'correction' | 'phone' | 'summary';
    valueEn: string;
    textEn: string;
  };
  /**
   * Structured intake: the patient's one-go story, what was extracted from it, and the few
   * follow-ups still to ask. Replaces the turn-by-turn planner loop.
   */
  intake?: {
    storyEn: string;
    /** The patient's story utterance: the citation for the confirmed points. */
    storyUtteranceId?: string;
    history: string[];
    medicines: string[];
    allergies: string[];
    /** Short bullet points of what the patient said (English). Made once; the patient confirms
     *  them at the booth and the doctor sees them first. */
    points: string[];
    /** The same points in the patient's language, for the confirmation screen. */
    pointsPatient?: string[];
    source: 'agent' | 'fallback';
    /** True once the patient pressed "Yes, that's right" on the points. */
    confirmed?: boolean;
    /** Correction rounds used on the points (max INTAKE_MAX_CORRECTIONS). */
    corrections: number;
    /** How many times an unclear answer to the points was re-asked (max 1). */
    repeats: number;
    /** True when the patient still disagreed after the last correction round. */
    disputed?: boolean;
  };
  followUpQueue?: NonNullable<BoothContext['pendingQuestion']>[];
  followUpAnswers?: { id: string; questionEn: string; answerEn: string }[];
  flags: { ruleId: string; label: string; action?: string }[];
  identify?: {
    phone?: string;
    name?: string;
    age?: number;
    sex?: 'MALE' | 'FEMALE' | 'OTHER';
    forWhom?: 'SELF' | 'FAMILY';
  };
};

export const emptyContext = (): BoothContext => ({ askedQuestionIds: [], flags: [] });

/** Safe parse for whatever Prisma returns from the JSON column. */
export function readContext(raw: unknown): BoothContext {
  if (raw && typeof raw === 'object') {
    const ctx = raw as Partial<BoothContext>;
    return {
      ...emptyContext(),
      ...ctx,
      askedQuestionIds: Array.isArray(ctx.askedQuestionIds) ? ctx.askedQuestionIds : [],
      flags: Array.isArray(ctx.flags) ? ctx.flags : [],
    };
  }
  return emptyContext();
}
