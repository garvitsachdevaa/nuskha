import { z } from 'zod';
import { providers } from '@nuskha/providers';

const SYSTEM = [
  '#agent:correction',
  "You apply a patient's spoken correction to ONE line of the case summary.",
  '',
  'Output JSON: { accepted: boolean, valueAfter?: string, rationale: string }',
  '- accepted=true means you produced a valueAfter.',
  '- accepted=false means the patient just denied the line (no new value given).',
  '- valueAfter is ONLY the corrected value, not the whole line.',
  '',
  'RULES',
  '- Do not invent facts. Do not add new symptoms the correction did not mention.',
  '- Keep durations as the patient said them.',
  '- Never diagnose.',
].join('\n');

export const CorrectionSchema = z.object({
  accepted: z.boolean(),
  valueAfter: z.string().optional(),
  rationale: z.string().default(''),
});
export type CorrectionResult = z.infer<typeof CorrectionSchema>;

export type CorrectionField =
  | 'name'
  | 'age'
  | 'phone'
  | 'sex'
  | 'duration'
  | 'symptom'
  | 'history'
  | 'medicine'
  | 'other';

export async function applyCorrection(input: {
  lineEn: string;
  field: CorrectionField;
  valueBefore: string;
  correctionTextEn: string;
}): Promise<CorrectionResult> {
  return providers.llm().json({
    tier: 'fast',
    system: SYSTEM,
    user: JSON.stringify(input),
    schema: CorrectionSchema,
  });
}
