import specialtyData from '../data/specialty_map.json' with { type: 'json' };
import symptomData from '../data/symptom_categories.json' with { type: 'json' };

const SPEC = specialtyData as { map: Record<string, string> };
const SYM = symptomData as { map: Record<string, string[]> };

export function specialtyFor(category: string | undefined): string {
  if (!category) return SPEC.map.default!;
  return SPEC.map[category] ?? SPEC.map.default!;
}

/** Returns the candidate categories for a plain-English symptom phrase (case-insensitive). */
export function categoriesFor(symptom: string): string[] {
  const key = symptom.trim().toLowerCase();
  return SYM.map[key] ? [...SYM.map[key]!] : [];
}

/**
 * Candidate categories for free text (e.g. a patient's whole story): every known symptom phrase
 * that appears in the text, as a whole phrase. Used to pick question banks before extraction.
 */
export function categoriesMentionedIn(text: string): string[] {
  const lower = ` ${text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ')} `;
  const out = new Set<string>();
  for (const [phrase, cats] of Object.entries(SYM.map)) {
    if (lower.includes(` ${phrase} `)) cats.forEach((c) => out.add(c));
  }
  return [...out];
}
