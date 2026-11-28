import { z } from 'zod';
import { providers } from '@nuskha/providers';

const SYSTEM = [
  '#agent:redflag',
  'You may ADD red-flag matches missed by the deterministic rules.',
  'You can NEVER remove a deterministic flag (R2, safety).',
  '',
  'Output JSON: { extraFlags: [{ label, evidence }] }',
  '- label is a short English phrase (e.g. "Severe bleeding").',
  '- evidence is a short quote from the text that triggered it.',
  '- Only add flags clearly supported by the text. When unsure, output an empty list.',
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
