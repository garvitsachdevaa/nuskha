import { CasePackageSchema, type CasePackage } from '@nuskha/contracts';
import { providers } from '@nuskha/providers';

const SYSTEM = [
  '#agent:case-summary',
  'You compile a doctor-facing case summary from booth data.',
  '',
  'EVERY citation.ref MUST be present in input.allowedCites — if nothing supports a fact, drop it.',
  'Severity CRITICAL only when a red flag fired or a value is clearly dangerous.',
  'IMPORTANT for chronic history or abnormal labs.',
  'Never diagnose. Never prescribe. oneLine is the chief complaint, not an assessment.',
  '',
  'Output JSON matching the CasePackage schema: { oneLine, highlights[], sections{symptoms,history,medicines,allergies,vitals,reports}, specialty{name,confidence} }',
].join('\n');

export type CaseSummaryInput = {
  sessionId: string;
  patient: { name?: string; age?: number; sex?: string; preferredLanguage?: string };
  symptomJson: unknown;
  history: { id: string; type: string; value: string; status: string }[];
  vitals: { id: string; bpSys?: number | null; bpDia?: number | null; pulse?: number | null; spo2?: number | null; tempC?: number | null; weightKg?: number | null }[];
  reports: { id: string; docType: string; findings?: string[]; abnormal?: string[]; medicines?: string[] }[];
  flags: { ruleId: string; label: string }[];
  categories: string[];
  allowedCites: { kind: 'patient_statement' | 'report' | 'vitals' | 'history'; ref: string; label: string }[];
};

export async function buildCasePackage(input: CaseSummaryInput): Promise<CasePackage> {
  return providers.llm().json({
    tier: 'smart',
    system: SYSTEM,
    user: JSON.stringify(input),
    schema: CasePackageSchema,
    maxTokens: 6000,
  });
}
