import { SymptomJsonSchema, type SymptomJson } from '@nuskha/contracts';
import { providers } from '@nuskha/providers';

const SYSTEM = [
  '#agent:intake',
  "You extract symptoms from a patient's own words (already translated to English).",
  '',
  'Output JSON: { symptoms: [{name, site, duration, severity, onset, pattern}], associated: [], negatives: [] }',
  '- Only include what the patient actually said. Do not guess diagnoses or add symptoms.',
  '- Use simple symptom names ("chest burning", "fever", "knee pain").',
  '- Keep durations exactly as the patient said them ("3 days", "since yesterday").',
  '- Put explicitly denied symptoms in `negatives`.',
  '- Use null for fields the patient did not mention.',
].join('\n');

/** Extract a structured symptom summary from the patient's English utterance. */
export async function runIntake(textEn: string): Promise<SymptomJson> {
  return providers.llm().json({
    tier: 'fast',
    system: SYSTEM,
    user: textEn,
    schema: SymptomJsonSchema,
  });
}
