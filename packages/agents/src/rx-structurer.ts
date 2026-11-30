// Agent: rx-structurer (Abhinav, A4). Turns the doctor's dictation into an RxDraft.
// It never adds or substitutes medicines (R1); the domain guard (guardDictatedDraft) re-checks that
// every medicine and alternative was actually said, so this prompt is the first line, not the only one.
import { z } from 'zod';
import { RxDraftSchema, type RxDraft } from '@nuskha/contracts';
import { providers, type LlmProvider } from '@nuskha/providers';

const SYSTEM = `#agent:rx-structurer
Convert the doctor's dictation into a prescription draft.
Rules:
- Include ONLY medicines the doctor said. Never add, never substitute.
- Keep doses, frequency (as "1-0-1" morning-afternoon-night), timing (BEFORE_FOOD/AFTER_FOOD/ANY), duration in days exactly as said.
- Frequency words: "once a day"/"OD"/"din mein ek baar" with no time said → "1-0-0" (morning); "at night"/"HS"/"raat ko" → "0-0-1";
  "twice"/"BD"/"do baar" → "1-0-1"; "three times"/"TDS"/"teen baar" → "1-1-1". If a time of day IS said, use it.
  frequency is ALWAYS three digits like "1-0-1". "As needed"/"SOS"/"after each loose motion" → "0-0-0", and put
  when to take it in instructionsEn (e.g. "After each loose stool").
- dose always includes its unit: "1 tablet", "2 tablets", "5 ml", "1 sachet", "apply thinly" (never a bare number).
- strength is the medicine strength ("40 mg", "650 mg"); a number said right after the name (Pan 40, Dolo 650) is the strength.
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
    // Structuring what the doctor said needs no open reasoning: minimal keeps it to ~5 s (25–45 s at low).
    effort: 'minimal',
  });
}

const ROMANIZE = `#agent:romanize
Write the user's text in English (Latin) letters exactly as it is spoken: transliterate, do not translate.
Keep every word, number and medicine name, in the same order. Add nothing, drop nothing.
Example: "पैन 40 एक टैबलेट सुबह" → "Pan 40 ek tablet subah".
Output JSON: { "text": string }`;

/**
 * Dictation in Hindi/Telugu/… script, in English letters. Speech-to-text writes Hindi in Devanagari
 * ("पैन 40"), but the R1/R5 check that every medicine was really said compares English letters, so
 * without this every medicine dictated in Hindi was dropped. Null when the text is already in
 * English letters. Runs alongside structureDictation, so it adds no waiting.
 */
export async function romanizeDictation(text: string, llm: LlmProvider = providers.llm()): Promise<string | null> {
  if (!/[\u0900-\u0DFF\u0600-\u06FF]/.test(text)) return null; // Indic or Urdu script present?
  const r = await llm.json({
    tier: 'smart',
    effort: 'minimal',
    system: ROMANIZE,
    user: text,
    schema: z.object({ text: z.string() }),
    maxTokens: 2000,
  });
  return r.text.trim() || null;
}
