import { z } from 'zod';
import { CitationSchema, FactSchema } from './citation';
export const HighlightSchema = z.object({
  severity: z.enum(['CRITICAL', 'IMPORTANT', 'INFO']),
  text: z.string(),
  citations: z.array(CitationSchema).min(1),
});
export const CasePackageSchema = z.object({
  oneLine: z.string(),
  highlights: z.array(HighlightSchema),
  sections: z.object({
    symptoms: z.array(FactSchema),
    history: z.array(FactSchema),
    medicines: z.array(FactSchema),
    allergies: z.array(FactSchema),
    vitals: z.array(FactSchema),
    reports: z.array(FactSchema),
  }),
  specialty: z.object({ name: z.string(), confidence: z.number().min(0).max(1) }),
});
export type CasePackage = z.infer<typeof CasePackageSchema>;

// Doctor-only (R3). Never include in booth/patient/telephony payloads.
export const ConsiderationSchema = z.object({ category: z.string(), rationale: z.string() });
export const DoctorOnlyConsiderationsSchema = z.object({
  label: z.literal('AI-generated considerations, not a diagnosis'),
  items: z.array(ConsiderationSchema),
});
export type DoctorOnlyConsiderations = z.infer<typeof DoctorOnlyConsiderationsSchema>;
