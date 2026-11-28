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
