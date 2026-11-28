// Prescribing rules (R10), medicine catalog matching, dictation guards (R1/R5) and the draft hash
// used to tie a preview to the exact draft that gets signed (R4). Abhinav, A4. Pure: no DB access.
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { RxDraft } from '@nuskha/contracts';
import rulesJson from '../../../config/prescribing_rules.json';
import catalogJson from '../../clinical/data/medicines.json';

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------
export type ConsultMode = 'ASYNC' | 'LIVE_AUDIO' | 'VIDEO';

const RulesSchema = z.object({
  version: z.string(),
  rules: z.array(
    z.object({
      mode: z.enum(['ASYNC', 'LIVE_AUDIO', 'VIDEO']),
      consult: z.enum(['FIRST', 'FOLLOW_UP']),
      allowed: z.array(z.string()),
    }),
  ),
  neverAllowed: z.array(z.string()),
});
export const PRESCRIBING_RULES = RulesSchema.parse(rulesJson);

export type CheckResult =
  | { ok: true }
  | { ok: false; reason: 'UNKNOWN_MEDICINE' | 'NOT_ALLOWED_IN_TELECONSULT' }
  | { ok: false; reason: 'NEEDS_VIDEO_OR_FOLLOWUP'; suggestMode: 'VIDEO' };

/** R10: may this medicine category be prescribed in this consult mode? Conservative by default. */
export function checkItem(category: string | null | undefined, mode: ConsultMode, firstConsult: boolean): CheckResult {
  if (!category) return { ok: false, reason: 'UNKNOWN_MEDICINE' };
  if (PRESCRIBING_RULES.neverAllowed.includes(category)) return { ok: false, reason: 'NOT_ALLOWED_IN_TELECONSULT' };
  const rule = PRESCRIBING_RULES.rules.find((r) => r.mode === mode && r.consult === (firstConsult ? 'FIRST' : 'FOLLOW_UP'));
  if (!rule || !rule.allowed.includes(category)) return { ok: false, reason: 'NEEDS_VIDEO_OR_FOLLOWUP', suggestMode: 'VIDEO' };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Medicine catalog
// ---------------------------------------------------------------------------
const MedicineSchema = z.object({
  generic: z.string(),
  brands: z.array(z.string()),
  strengths: z.array(z.string()),
  forms: z.array(z.string()),
  category: z.string(),
  purposeEn: z.string(),
});
export type Medicine = z.infer<typeof MedicineSchema>;
const CatalogSchema = z.object({ version: z.string(), medicines: z.array(MedicineSchema) });
export const MEDICINE_CATALOG = CatalogSchema.parse(catalogJson);

/** Lowercase, drop strengths/punctuation/brackets so "Pan-40 mg" ≈ "pan". */
export function normaliseName(s: string): string {
  return s
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/\d+(\.\d+)?\s*(mg|mcg|g|ml|iu|%)\b/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\b(tablet|tab|tabs|capsule|cap|syrup|susp|suspension|injection|inj|cream|gel|ointment|drops|sachet|inhaler)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length]!;
}

/** Edit-distance budget: exact for very short names (avoid "pan" ≈ "pain"), ≤ 2 otherwise. */
const budget = (n: string) => (n.length <= 4 ? 0 : n.length <= 6 ? 1 : 2);

export type MedicineMatch = { medicine: Medicine; matchedBrand: string | null; distance: number };

/** Match a spoken/typed name to the catalog by generic or brand (case-insensitive, Levenshtein ≤ 2). */
export function matchMedicine(name: string | null | undefined): MedicineMatch | null {
  const n = normaliseName(name ?? '');
  if (!n) return null;
  let best: MedicineMatch | null = null;
  for (const m of MEDICINE_CATALOG.medicines) {
    const candidates: [string, string | null][] = [[normaliseName(m.generic), null], ...m.brands.map((b) => [normaliseName(b), b] as [string, string | null])];
    for (const [cand, brand] of candidates) {
      if (!cand) continue;
      const d = levenshtein(n, cand);
      if (d <= budget(cand) && (!best || d < best.distance)) best = { medicine: m, matchedBrand: brand, distance: d };
    }
  }
  return best;
}

export function searchMedicines(q: string, limit = 12): Medicine[] {
  const n = normaliseName(q);
  if (!n) return MEDICINE_CATALOG.medicines.slice(0, limit);
  const hits = MEDICINE_CATALOG.medicines.filter(
    (m) => normaliseName(m.generic).includes(n) || m.brands.some((b) => normaliseName(b).includes(n)),
  );
  return hits.slice(0, limit);
}

/** Every catalog name (generic + brands), for "no unknown medicine names" checks (R1/R5). */
export function allMedicineNames(): string[] {
  return MEDICINE_CATALOG.medicines.flatMap((m) => [m.generic, ...m.brands]);
}

/**
 * Was this medicine name actually said in the transcript? Fuzzy: compares the name against every
 * window of the same number of words (so "pantoprazol" in speech still counts).
 */
export function mentionedIn(transcript: string, name: string | null | undefined): boolean {
  const target = normaliseName(name ?? '');
  if (!target) return false;
  const words = normaliseName(transcript).split(' ').filter(Boolean);
  const size = target.split(' ').length;
  for (let i = 0; i + size <= words.length; i++) {
    const window = words.slice(i, i + size).join(' ');
    if (levenshtein(window, target) <= budget(target)) return true;
  }
  return false;
}

/** Exact (normalised, whole-word) mention, for text an AI wrote; no edit-distance slack. */
export function mentionedExactly(text: string, name: string): boolean {
  const target = normaliseName(name);
  if (!target) return false;
  return ` ${normaliseName(text)} `.includes(` ${target} `);
}

/**
 * R1/R5: a finder that returns a catalog medicine name mentioned in a text that is NOT part of this
 * prescription (its generics, brands and doctor-listed alternatives, plus every catalog alias of those).
 * Uses exact matching: fuzzy matching is for speech transcripts, and here it caused false alarms
 * (e.g. the alternative "Pantocid" is within 2 edits of the generic "antacid").
 */
export function unexpectedMedicineFinder(
  items: { medicineGeneric: string; medicineBrand: string | null; allowedAlternatives: string[] }[],
): (text: string) => string | null {
  const allowed = new Set<string>();
  for (const i of items) {
    for (const n of [i.medicineGeneric, i.medicineBrand, ...i.allowedAlternatives]) {
      if (!n) continue;
      allowed.add(normaliseName(n));
      const m = matchMedicine(n);
      if (m) [m.medicine.generic, ...m.medicine.brands].forEach((x) => allowed.add(normaliseName(x)));
    }
  }
  const others = allMedicineNames().filter((n) => !allowed.has(normaliseName(n)));
  return (text: string) => others.find((n) => mentionedExactly(text, n)) ?? null;
}

// ---------------------------------------------------------------------------
// Dictation guards (second line of defence for R1/R5 after the structurer prompt)
// ---------------------------------------------------------------------------
export type GuardedItem = RxDraft['items'][number] & { category: string | null };
export type DroppedItem = { name: string; reason: 'NOT_IN_DICTATION' };
export type DroppedAlternative = { medicine: string; alternative: string; reason: 'NOT_IN_DICTATION' };

/**
 * - Drops any item whose generic AND brand are both absent from the transcript (never add medicines).
 * - Drops alternatives that weren't said (only doctor-stated alternatives, R5).
 * - Matches to the catalog: brand → generic, attaches category; no match → unclear.
 * - Danger signs come only from the dictation (the structurer is told so); kept as given.
 */
export function guardDictatedDraft(draft: RxDraft, transcript: string) {
  const items: GuardedItem[] = [];
  const dropped: DroppedItem[] = [];
  const droppedAlternatives: DroppedAlternative[] = [];

  for (const it of draft.items) {
    const said = mentionedIn(transcript, it.medicineGeneric) || mentionedIn(transcript, it.medicineBrand);
    if (!said) {
      dropped.push({ name: it.medicineBrand || it.medicineGeneric, reason: 'NOT_IN_DICTATION' });
      continue;
    }
    const match = matchMedicine(it.medicineBrand) ?? matchMedicine(it.medicineGeneric);
    const alternatives = it.allowedAlternatives.filter((a) => {
      const ok = mentionedIn(transcript, a);
      if (!ok) droppedAlternatives.push({ medicine: it.medicineGeneric, alternative: a, reason: 'NOT_IN_DICTATION' });
      return ok;
    });
    items.push({
      ...it,
      medicineGeneric: match ? match.medicine.generic : it.medicineGeneric,
      medicineBrand: it.medicineBrand ?? match?.matchedBrand ?? null,
      allowedAlternatives: alternatives,
      category: match?.medicine.category ?? null,
      unclear: it.unclear || !match,
    });
  }
  return { items, dropped, droppedAlternatives };
}

// ---------------------------------------------------------------------------
// Draft hash (preview must match the draft being signed)
// ---------------------------------------------------------------------------
export type HashableItem = {
  id: string;
  medicineGeneric: string;
  medicineBrand: string | null;
  strength: string | null;
  form: string | null;
  dose: string;
  frequency: string;
  timing: string;
  durationDays: number;
  instructionsEn: string | null;
  allowedAlternatives: string[];
};

export function draftHash(rx: {
  items: HashableItem[];
  adviceEn: string | null;
  dangerSigns: string[];
  followUpDays: number | null;
  language: string;
}): string {
  const items = [...rx.items]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((i) => [i.id, i.medicineGeneric, i.medicineBrand, i.strength, i.form, i.dose, i.frequency, i.timing, i.durationDays, i.instructionsEn, [...i.allowedAlternatives].sort()]);
  return createHash('sha256')
    .update(JSON.stringify([items, rx.adviceEn ?? '', [...rx.dangerSigns], rx.followUpDays ?? null, rx.language]))
    .digest('hex');
}

/** "1-0-1" ↔ [true,false,true]. Anything else is invalid. */
export const FREQUENCY_RE = /^[01]-[01]-[01]$/;
