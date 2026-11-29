import { z } from 'zod';
import { providers } from '@nuskha/providers';

const SYSTEM = [
  '#agent:redflag',
  'You may ADD red-flag matches missed by the deterministic rules.',
  'You can NEVER remove a deterministic flag (R2, safety).',
  '',
  'A red flag means the patient needs EMERGENCY care NOW (call 108), not a routine doctor review.',
  'Flag only when the text clearly describes an emergency, for example:',
  '- chest pain or pressure that is severe, crushing, or spreads to the arm, jaw or back, or comes with sweating or breathlessness',
  '- difficulty breathing at rest, blue lips, choking',
  '- fainting, fits, confusion, sudden weakness of one side, slurred speech',
  '- heavy bleeding, vomiting blood, black stools',
  '- thoughts of self-harm or suicide',
  'Do NOT flag common, non-urgent complaints such as: burning or acidity after food (heartburn), mild cough or cold,',
  'mild fever without danger signs, body ache, mild headache, constipation, itching.',
  '',
  'Output JSON: { extraFlags: [{ label, evidence }] }',
  '- label is a short English phrase (e.g. "Severe bleeding").',
  '- evidence is a short quote from the text that triggered it.',
  '- When unsure, output an empty list. The deterministic rules and the doctor are the safety net.',
].join('\n');

export const RedflagOut = z.object({
  extraFlags: z.array(z.object({ label: z.string(), evidence: z.string() })).default([]),
});
export type RedflagOut = z.infer<typeof RedflagOut>;

export async function runRedflagAgent(
  textEn: string,
  existingLabels: string[] = [],
): Promise<{ label: string; evidence: string }[]> {
  const out = await providers.llm().json({
    tier: 'fast',
    system: SYSTEM,
    user: JSON.stringify({ textEn, existingLabels }),
    schema: RedflagOut,
  });
  const seen = new Set(existingLabels.map((l) => l.toLowerCase()));
  return out.extraFlags.filter((f) => {
    const k = f.label.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
