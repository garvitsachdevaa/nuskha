// Agent: rx-structurer (Abhinav, A4). Turns the doctor's dictation into an RxDraft.
// It never adds or substitutes medicines (R1); the domain guard (guardDictatedDraft) re-checks that
// every medicine and alternative was actually said, so this prompt is the first line, not the only one.
import { RxDraftSchema, type RxDraft } from '@nuskha/contracts';
import { providers, type LlmProvider } from '@nuskha/providers';

const SYSTEM = `#agent:rx-structurer
Convert the doctor's dictation into a prescription draft.
Rules:
- Include ONLY medicines the doctor said. Never add, never substitute.
- Keep doses, frequency (as "1-0-1" morning-afternoon-night), timing (BEFORE_FOOD/AFTER_FOOD/ANY), duration in days exactly as said.
- If a name or dose is unclear, set "unclear": true for that item.
- allowedAlternatives: only alternatives the doctor explicitly said (e.g. "if Pan not available give Pantocid").
- dangerSigns: only those the doctor said; if none were said, return [].
- The dictation may mix Hindi/Telugu and English. Medicine names stay as said (English spelling).
Output RxDraft JSON:
{ "provisionalDiagnosis": string|null, "items": [{ "medicineGeneric", "medicineBrand"|null, "strength"|null, "form"|null,
  "dose", "frequency", "timing", "durationDays", "instructionsEn"|null, "allowedAlternatives": [], "unclear": boolean }],
  "adviceEn": string|null, "followUpDays": number|null, "dangerSigns": [] }`;

/** Throws KeyNotSetError if no LLM key. Output is zod-validated (RxDraftSchema). */
export async function structureDictation(dictation: string, llm: LlmProvider = providers.llm()): Promise<RxDraft> {
  return llm.json({
    tier: 'smart',
    system: SYSTEM,
    user: `DICTATION:\n${dictation}`,
    schema: RxDraftSchema,
    maxTokens: 3000,
    effort: 'low', // structure what the doctor said; no open reasoning (was ~40 s per try at default)
  });
}
