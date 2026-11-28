import { z } from 'zod';
export const CitationSchema = z.object({
  kind: z.enum(['patient_statement', 'report', 'vitals', 'history']),
  ref: z.string(), // utterance id | report id | vitals id | history id
  label: z.string(), // e.g. "Patient said at 10:42"
});
export type Citation = z.infer<typeof CitationSchema>;
export const FactSchema = z.object({ text: z.string(), citations: z.array(CitationSchema).min(1) });
export type Fact = z.infer<typeof FactSchema>;
