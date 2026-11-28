import { z } from 'zod';
import { providers } from '@nuskha/providers';

const SYSTEM = [
  '#agent:report-summary',
  'You summarise a medical document whose text has already been extracted by OCR.',
  '',
  'Output JSON: { docType, date, findings: string[], abnormal: string[], medicines: string[], unreadable: boolean }',
  '- docType is LAB | PRESCRIPTION | IMAGING | DISCHARGE | OTHER',
  '- date is YYYY-MM-DD if clearly printed; otherwise null.',
  '- abnormal entries carry the value and the source reference flag (e.g. "LDL 162 mg/dL (high)").',
  '- Keep medicine names in English.',
  '- Never invent values. Do not diagnose. Do not interpret abnormal beyond what the report itself says.',
].join('\n');

export const ReportSummarySchema = z.object({
  docType: z.enum(['LAB', 'PRESCRIPTION', 'IMAGING', 'DISCHARGE', 'OTHER']),
  date: z.string().nullable(),
  findings: z.array(z.string()).default([]),
  abnormal: z.array(z.string()).default([]),
  medicines: z.array(z.string()).default([]),
  unreadable: z.boolean().default(false),
});
export type ReportSummary = z.infer<typeof ReportSummarySchema>;

export async function summariseReport(ocrText: string): Promise<ReportSummary> {
  return providers.llm().json({
    tier: 'smart',
    system: SYSTEM,
    user: ocrText.slice(0, 20000),
    schema: ReportSummarySchema,
  });
}
