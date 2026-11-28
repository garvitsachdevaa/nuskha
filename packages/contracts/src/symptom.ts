import { z } from 'zod';
export const SymptomSchema = z.object({
  name: z.string(),
  site: z.string().nullish(),
  duration: z.string().nullish(),
  severity: z.enum(['mild', 'moderate', 'severe']).nullish(),
  onset: z.string().nullish(),
  pattern: z.string().nullish(),
});
export const SymptomJsonSchema = z.object({
  symptoms: z.array(SymptomSchema),
  associated: z.array(z.string()),
  negatives: z.array(z.string()),
});
export type SymptomJson = z.infer<typeof SymptomJsonSchema>;
