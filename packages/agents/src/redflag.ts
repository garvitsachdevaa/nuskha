import { z } from 'zod';
import { providers } from '@nuskha/providers';

const SYSTEM = [
  '#agent:redflag',
  'You may ADD red-flag matches that the deterministic keyword rules missed.',
  'You can NEVER remove a deterministic flag (R2, safety).',
  '',
  'CRITICAL RULES:',
  '1. Default to an empty list. The deterministic rules already cover: unconscious,',
  '   seizure, chest pain + radiation/sweating/breathlessness, stroke signs,',
  '   fever + bleeding/stiff neck, pregnancy bleeding, self-harm, severe dehydration,',
  '   SpO2 < 92, BP >= 180/120, pulse < 40 or > 130, temp >= 40C. If none of those',
  '   are in the text, return [].',
  '2. NEVER fire on a bare symptom name. "Chest burning", "chest pain", "cough",',
  '   "fever", "headache", "joint pain" — on their own — are NOT emergencies.',
  '   The adaptive questions that follow differentiate between cardiac/acid-reflux/',
  '   musculoskeletal/respiratory. Firing on a bare complaint blocks that triage.',
  '3. Only add a flag when the text explicitly describes a dangerous clinical sign',
  '   the rules missed — e.g. widespread blistering drug reaction, severe anaphylaxis,',
  '   choking, altered consciousness. Not "my throat hurts" but "I can\'t breathe',
  '   and my face is swelling".',
  '',
  'Output JSON: { extraFlags: [{ label, evidence }] }',
  '- label is a short English phrase (e.g. "Severe anaphylaxis").',
  '- evidence is a short quote from the text that clearly supports it.',
  '',
  'When unsure → { "extraFlags": [] }. The doctor sees the full case and can trigger',
  'emergency themselves if needed.',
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
