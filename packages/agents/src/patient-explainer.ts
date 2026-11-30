// Agent: patient-explainer (Abhinav; used by the A4 preview, finished in A5).
// Writes simple, spoken-style instructions in the patient's language from the APPROVED draft only.
// Never adds medicines, diagnoses or advice (R1/R5). If the agent is unavailable or its output fails
// validation, a deterministic English template built from the prescription fields is used instead.
import { z } from 'zod';
import { providers, type LlmProvider } from '@nuskha/providers';

export type ExplainerItem = {
  id: string;
  medicineGeneric: string;
  medicineBrand: string | null;
  strength: string | null;
  form: string | null;
  dose: string;
  frequency: string; // "1-0-1"
  timing: string; // BEFORE_FOOD | AFTER_FOOD | ANY
  durationDays: number;
  instructionsEn: string | null;
  allowedAlternatives: string[];
  purposeEn: string | null;
};

export type ExplainerInput = {
  language: string; // e.g. te-IN
  languageName: string; // e.g. Telugu
  patientName: string;
  doctorName: string;
  items: ExplainerItem[];
  adviceEn: string | null;
  dangerSigns: string[];
  followUpDays: number | null;
};

export const SEGMENT_IDS = ['condition', 'alternatives', 'advice', 'danger', 'closing'] as const;

export const ExplainerOutputSchema = z.object({
  advicePatient: z.string(),
  items: z.array(z.object({ id: z.string(), instructionsPatient: z.string() })),
  dangerSignsPatient: z.array(z.string()),
  callSegments: z.array(z.object({ id: z.string(), text: z.string() })),
});
export type ExplainerOutput = z.infer<typeof ExplainerOutputSchema>;

const SYSTEM = `#agent:patient-explainer
Write simple spoken-style text in the requested language for a patient who may not read well.
STRICT: say ONLY what is in the prescription. Never add any advice, tip or warning of your own — no drinking
water, diet, rest, missed-dose rules, side effects or "see a doctor" lines unless the prescription says so.
Do not add medicines. Do not name or guess any disease or diagnosis.
Write everything in the requested language. Only medicine names stay in English letters.
After each medicine name, give its purpose (if provided) in brackets, translated into the requested language.
Say how often in words ("in the morning", "three times a day: morning, afternoon and night") — never codes like "1-0-1".
Use the right verb for the form: tablets/capsules are taken or swallowed (in Telugu "వేసుకోండి", not "తాగండి"),
syrups and ORS are drunk, creams are applied. Address the patient respectfully.
Each medicine's text MUST include the doctor's extra instruction for it (instructionsEn, e.g. "For fever only"),
translated — never drop it.
Alternatives: mention ONLY the alternatives listed for that medicine ("if <brand> is not available, <alternative>"),
written in the requested language. Never use words of any other Indian language.
advicePatient = ONLY the doctor's advice, translated (empty string if there is none); no greeting or summary there.
dangerSignsPatient = the doctor's danger signs, translated, one per entry.
Output JSON: {
  "advicePatient": string,
  "items": [{ "id": string, "instructionsPatient": string }],
  "dangerSignsPatient": string[],
  "callSegments": [{ "id": "condition"|"med_<id>"|"alternatives"|"advice"|"danger"|"closing", "text": string }]
}
"items" must contain exactly one entry per prescription item id. The "condition" segment only says that the doctor reviewed the case and prescribed medicines.`;

/**
 * R1/R5 validation. `findUnexpectedMedicine(text)` returns a medicine name mentioned in `text` that is
 * not part of this prescription (incl. its doctor-listed alternatives), or null.
 */
/** Unicode block of each language's script (others may only be English letters, digits, punctuation). */
const SCRIPT: Record<string, RegExp> = {
  hi: /[\u0900-\u097F]/, mr: /[\u0900-\u097F]/, ne: /[\u0900-\u097F]/, sa: /[\u0900-\u097F]/, mai: /[\u0900-\u097F]/,
  kok: /[\u0900-\u097F]/, brx: /[\u0900-\u097F]/, doi: /[\u0900-\u097F]/, bn: /[\u0980-\u09FF]/, as: /[\u0980-\u09FF]/,
  pa: /[\u0A00-\u0A7F]/, gu: /[\u0A80-\u0AFF]/, or: /[\u0B00-\u0B7F]/, ta: /[\u0B80-\u0BFF]/, te: /[\u0C00-\u0C7F]/,
  kn: /[\u0C80-\u0CFF]/, ml: /[\u0D00-\u0D7F]/, ur: /[\u0600-\u06FF]/, ks: /[\u0600-\u06FF]/, sd: /[\u0600-\u06FF]/,
};
const ANY_INDIC = /[\u0600-\u06FF\u0900-\u0D7F\u1C50-\u1C7F\uABC0-\uABFF]/g;

/** A character from another language's script (e.g. a Hindi word inside Telugu), or null. */
export function foreignScript(text: string, language: string): string | null {
  const own = SCRIPT[language.split('-')[0] ?? ''];
  if (!own) return null; // English, or a script we don't check
  for (const ch of text.match(ANY_INDIC) ?? []) if (!own.test(ch)) return ch;
  return null;
}

export function validateExplainer(
  out: ExplainerOutput,
  itemIds: string[],
  findUnexpectedMedicine: (text: string) => string | null,
  input?: Pick<ExplainerInput, 'language' | 'items'>,
): { ok: true } | { ok: false; reason: string } {
  const got = out.items.map((i) => i.id).sort();
  const want = [...itemIds].sort();
  if (got.length !== want.length || got.some((id, i) => id !== want[i])) return { ok: false, reason: 'ITEM_IDS_MISMATCH' };
  const allowedSeg = new Set<string>([...SEGMENT_IDS, ...itemIds.map((id) => `med_${id}`)]);
  for (const s of out.callSegments) if (!allowedSeg.has(s.id)) return { ok: false, reason: `UNKNOWN_SEGMENT:${s.id}` };
  if (!out.callSegments.some((s) => s.id === 'closing')) return { ok: false, reason: 'NO_CLOSING' };
  const texts = [out.advicePatient, ...out.items.map((i) => i.instructionsPatient), ...out.dangerSignsPatient, ...out.callSegments.map((s) => s.text)];
  for (const t of texts) {
    const bad = findUnexpectedMedicine(t);
    if (bad) return { ok: false, reason: `UNEXPECTED_MEDICINE:${bad}` };
  }
  if (input) {
    // Written in the patient's own script (no Hindi word inside Telugu, etc.).
    for (const t of texts) {
      const ch = foreignScript(t, input.language);
      if (ch) return { ok: false, reason: `MIXED_SCRIPT:${ch}` };
    }
    // R5: every alternative the doctor allowed must reach the patient.
    const all = texts.join(' ').toLowerCase();
    for (const it of input.items) {
      for (const alt of it.allowedAlternatives) {
        if (!all.includes(alt.toLowerCase())) return { ok: false, reason: `MISSING_ALTERNATIVE:${alt}` };
      }
    }
  }
  return { ok: true };
}

/** Throws KeyNotSetError if no LLM key; returns null if the output fails validation. */
export async function explainPrescription(
  input: ExplainerInput,
  findUnexpectedMedicine: (text: string) => string | null,
  llm: LlmProvider = providers.llm(),
): Promise<{ output: ExplainerOutput } | { output: null; reason: string }> {
  const out = await llm.json({
    tier: 'smart',
    system: SYSTEM,
    user: `LANGUAGE: ${input.languageName} (${input.language})\nPATIENT NAME: ${input.patientName}\nDOCTOR: ${input.doctorName}\nPRESCRIPTION:\n${JSON.stringify(
      {
        items: input.items,
        adviceEn: input.adviceEn,
        dangerSigns: input.dangerSigns,
        followUpDays: input.followUpDays,
      },
      null,
      1,
    )}`,
    schema: ExplainerOutputSchema,
    maxTokens: 4000,
    effort: 'minimal', // explain the given prescription: the full model at minimal reasoning writes correct Indian-language text in a few seconds
  });
  const v = validateExplainer(out, input.items.map((i) => i.id), findUnexpectedMedicine, input);
  return v.ok ? { output: out } : { output: null, reason: v.reason };
}

// ---------------------------------------------------------------------------
// Deterministic English template (no keys needed; also the safe fallback)
// ---------------------------------------------------------------------------
function slots(frequency: string): string {
  const [m, a, n] = frequency.split('-').map((x) => x === '1');
  const parts = [m && 'in the morning', a && 'in the afternoon', n && 'at night'].filter(Boolean) as string[];
  if (parts.length === 0) return 'as directed';
  if (parts.length === 1) return `once a day, ${parts[0]}`;
  const times = parts.length === 2 ? 'twice' : 'three times';
  return `${times} a day, ${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
const TIMING: Record<string, string> = { BEFORE_FOOD: 'before food', AFTER_FOOD: 'after food', ANY: 'with or without food' };

export function templateItemInstruction(i: ExplainerItem): string {
  const name = `${i.medicineGeneric}${i.medicineBrand ? ` (${i.medicineBrand})` : ''}${i.purposeEn ? ` [for ${i.purposeEn}]` : ''}`;
  const extra = i.instructionsEn ? ` ${i.instructionsEn.trim().replace(/\.?$/, '.')}` : '';
  return `${name}: take ${i.dose}, ${slots(i.frequency)}, ${TIMING[i.timing] ?? 'as directed'}, for ${i.durationDays} days.${extra}`;
}

export function templateExplanation(input: ExplainerInput): ExplainerOutput {
  const items = input.items.map((i) => ({ id: i.id, instructionsPatient: templateItemInstruction(i) }));
  const alternatives = input.items
    .filter((i) => i.allowedAlternatives.length > 0)
    .map((i) => `If ${i.medicineBrand ?? i.medicineGeneric} is not available, you may take ${i.allowedAlternatives.join(' or ')} instead.`)
    .join(' ');
  const danger = input.dangerSigns.length
    ? `Come back to the health centre or call 108 immediately if you have: ${input.dangerSigns.join('; ')}.`
    : '';
  const closing = input.followUpDays
    ? `Please see the doctor again in ${input.followUpDays} days. Thank you.`
    : 'Thank you.';
  const callSegments = [
    { id: 'condition', text: `${input.doctorName} has reviewed your case and prescribed the following medicines.` },
    ...items.map((i) => ({ id: `med_${i.id}`, text: i.instructionsPatient })),
    ...(alternatives ? [{ id: 'alternatives', text: alternatives }] : []),
    ...(input.adviceEn ? [{ id: 'advice', text: input.adviceEn }] : []),
    ...(danger ? [{ id: 'danger', text: danger }] : []),
    { id: 'closing', text: closing },
  ];
  return { advicePatient: input.adviceEn ?? '', items, dangerSignsPatient: [...input.dangerSigns], callSegments };
}
