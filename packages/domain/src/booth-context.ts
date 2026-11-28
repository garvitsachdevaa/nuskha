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
    field: 'name' | 'age' | 'duration' | 'answer' | 'correction' | 'phone';
    valueEn: string;
    textEn: string;
  };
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
