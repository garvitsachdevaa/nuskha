// Agent: teachback (Abhinav, A6). Compares how the patient says they will take a medicine with the
// prescription item. Conservative: anything not clearly matching dose, frequency and timing is WRONG/UNCLEAR.
import { z } from 'zod';
import { providers, type LlmProvider } from '@nuskha/providers';

export const TeachbackSchema = z.object({ result: z.enum(['CORRECT', 'WRONG', 'UNCLEAR']) });
export type TeachbackResult = z.infer<typeof TeachbackSchema>['result'];

const SYSTEM = `#agent:teachback
You check a patient's teach-back on a phone call. Compare what the patient said with the prescription item.
CORRECT only if the patient's words match the dose, how many times a day (or which times), and food timing.
Missing or different dose/frequency/timing → WRONG. Silence, noise or off-topic → UNCLEAR.
Do not give advice. Output JSON: { "result": "CORRECT" | "WRONG" | "UNCLEAR" }`;

/** Throws KeyNotSetError if no LLM key (callers treat that as UNCLEAR). */
export async function checkTeachback(
  args: { itemDescription: string; patientWordsEn: string },
  llm: LlmProvider = providers.llm(),
): Promise<TeachbackResult> {
  if (!args.patientWordsEn.trim()) return 'UNCLEAR';
  const r = await llm.json({
    tier: 'fast',
    system: SYSTEM,
    user: `PRESCRIPTION ITEM: ${args.itemDescription}\nPATIENT SAID (English): ${args.patientWordsEn}`,
    schema: TeachbackSchema,
    maxTokens: 300,
    effort: 'low', // a three-way check of the patient's words, not open reasoning
  });
  return r.result;
}
