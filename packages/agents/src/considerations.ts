import { z } from 'zod';
import { KNOWN_CATEGORIES } from '@nuskha/clinical';
import { providers } from '@nuskha/providers';

const SYSTEM = [
  '#agent:considerations',
  'You list clinical categories that could explain the patient complaint, for the doctor only (R3).',
  '',
  `Allowed categories: ${KNOWN_CATEGORIES.join(', ')}.`,
  '',
  'Output JSON: { items: [{ category, rationale }] } with 2-5 items.',
  '- Rationale is one short line, doctor-facing. Never shown to the patient.',
  '- Never diagnose. Never prescribe. Never rule anything in or out.',
].join('\n');

export const ConsiderationsOut = z.object({
  items: z
    .array(z.object({ category: z.string(), rationale: z.string() }))
    .min(1)
    .max(8),
});
export type ConsiderationsOut = z.infer<typeof ConsiderationsOut>;

/**
 * Returns doctor-only candidate categories for the booth to feed into the question planner.
 * Any returned category not in KNOWN_CATEGORIES is dropped.
 */
export async function runConsiderations(symptomsEn: string): Promise<string[]> {
  const out = await providers.llm().json({
    tier: 'smart',
    system: SYSTEM,
    user: symptomsEn,
    schema: ConsiderationsOut,
  });
  const allowed = new Set(KNOWN_CATEGORIES);
  const cats: string[] = [];
  for (const it of out.items) {
    if (allowed.has(it.category) && !cats.includes(it.category)) cats.push(it.category);
  }
  return cats.slice(0, 5);
}

/** Variant that returns both the deduped categories and the rationales (for storing doctor-only). */
export async function runConsiderationsWithRationale(
  symptomsEn: string,
): Promise<{ category: string; rationale: string }[]> {
  const out = await providers.llm().json({
    tier: 'smart',
    system: SYSTEM,
    user: symptomsEn,
    schema: ConsiderationsOut,
  });
  const allowed = new Set(KNOWN_CATEGORIES);
  const seen = new Set<string>();
  const items: { category: string; rationale: string }[] = [];
  for (const it of out.items) {
    if (!allowed.has(it.category) || seen.has(it.category)) continue;
    seen.add(it.category);
    items.push(it);
  }
  return items.slice(0, 5);
}
