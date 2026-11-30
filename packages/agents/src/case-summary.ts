import { CasePackageSchema, type CasePackage } from '@nuskha/contracts';
import { providers } from '@nuskha/providers';

const SYSTEM = [
  '#agent:case-summary',
  'You compile a doctor-facing case summary from booth data. The doctor reads it in under a minute.',
  '',
  'SOURCES: `confirmedPoints` are short points the patient checked and confirmed at the booth: use them',
  'as the main source for symptoms (cite the patient statements they came from). Then add history,',
  'medicines, allergies, vitals and report findings from the input.',
  '',
  'CITATIONS: every fact and highlight needs at least one citation copied EXACTLY from',
  'input.allowedCites ({kind, ref, label}). If nothing in allowedCites supports a fact, leave it out.',
  'Never invent a ref.',
  '',
  'SEVERITY: CRITICAL only when a red flag fired or a value is clearly dangerous. IMPORTANT for',
  'chronic illness, abnormal vitals or abnormal labs. INFO otherwise. 0–4 highlights.',
  'Temperatures: write them in °F (input gives tempF).',
  'Never diagnose. Never prescribe. oneLine is the chief complaint in one sentence (age, sex,',
  'main problem, duration), not an assessment.',
  'specialty.name is one of: General Medicine, Cardiology, Paediatrics, Dermatology, Orthopaedics,',
  'Gynaecology, ENT, Ophthalmology, Psychiatry; confidence 0–1.',
  '',
  'OUTPUT exactly this JSON shape (empty arrays are fine):',
  '{',
  '  "oneLine": "45-year-old man with chest burning after food for 3 days.",',
  '  "highlights": [ { "severity": "IMPORTANT", "text": "BP 152/94 at the booth",',
  '                    "citations": [ { "kind": "vitals", "ref": "<ref from allowedCites>", "label": "<its label>" } ] } ],',
  '  "sections": {',
  '    "symptoms":  [ { "text": "Chest burning after food for 3 days", "citations": [ { "kind": "patient_statement", "ref": "...", "label": "..." } ] } ],',
  '    "history":   [ { "text": "...", "citations": [ ... ] } ],',
  '    "medicines": [ ], "allergies": [ ], "vitals": [ ], "reports": [ ]',
  '  },',
  '  "specialty": { "name": "General Medicine", "confidence": 0.7 }',
  '}',
].join('\n');

export type CaseSummaryInput = {
  sessionId: string;
  patient: { name?: string; age?: number; sex?: string; preferredLanguage?: string };
  symptomJson: unknown;
  history: { id: string; type: string; value: string; status: string }[];
  /** The patient's confirmed points from the structured intake (English). */
  confirmedPoints?: string[];
  vitals: { id: string; bpSys?: number | null; bpDia?: number | null; pulse?: number | null; spo2?: number | null; tempF?: number | null; weightKg?: number | null }[];
  reports: { id: string; docType: string; findings?: string[]; abnormal?: string[]; medicines?: string[] }[];
  flags: { ruleId: string; label: string }[];
  categories: string[];
  allowedCites: { kind: 'patient_statement' | 'report' | 'vitals' | 'history'; ref: string; label: string }[];
};

export async function buildCasePackage(input: CaseSummaryInput): Promise<CasePackage> {
  return providers.llm().json({
    tier: 'fast', // summarising given, cited facts: the fast model is accurate here and keeps submit quick
    system: SYSTEM,
    user: JSON.stringify(input),
    schema: CasePackageSchema,
    maxTokens: 6000,
    effort: 'low', // a careful summary of given facts, not open reasoning; keeps submit fast
  });
}
