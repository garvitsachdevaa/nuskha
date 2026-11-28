// Agent: followup (Abhinav, A7). Classifies how the patient says they feel on a check-in call.
// Conservative (R7): anything that sounds like a danger sign → DANGER; unsure → UNCLEAR (asked again,
// then a human callback). The deterministic danger screen in @nuskha/domain runs BEFORE this agent.
import { z } from 'zod';
import { providers, type LlmProvider } from '@nuskha/providers';

export const FollowupSchema = z.object({
  classification: z.enum(['BETTER', 'SAME', 'WORSE', 'DANGER', 'UNCLEAR']),
  nextAction: z.string().optional(),
});
export type FollowupClass = z.infer<typeof FollowupSchema>['classification'];

const SYSTEM = `#agent:followup
A patient on a follow-up phone call was asked: "How are you feeling compared to before: better, the same, or worse?"
Classify their answer. Rules:
- Any danger sign (chest pain, breathlessness, fainting, bleeding, confusion, severe pain, very high fever, swelling of face/lips) → DANGER.
- Mixed or partial improvement with any new or worse symptom → WORSE.
- Do not reassure, diagnose or give advice. If you cannot tell → UNCLEAR.
Output JSON: { "classification": "BETTER" | "SAME" | "WORSE" | "DANGER" | "UNCLEAR" }`;

/** Throws KeyNotSetError if no LLM key (callers treat that as UNCLEAR). */
export async function classifyFollowup(patientWordsEn: string, llm: LlmProvider = providers.llm()): Promise<FollowupClass> {
  if (!patientWordsEn.trim()) return 'UNCLEAR';
  const r = await llm.json({ tier: 'fast', system: SYSTEM, user: `PATIENT SAID (English): ${patientWordsEn}`, schema: FollowupSchema, maxTokens: 300 });
  return r.classification;
}
