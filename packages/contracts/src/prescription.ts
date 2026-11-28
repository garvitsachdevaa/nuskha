import { z } from 'zod';
export const RxItemDraftSchema = z.object({
  medicineGeneric: z.string(),
  medicineBrand: z.string().nullish(),
  strength: z.string().nullish(),
  form: z.string().nullish(),
  dose: z.string(),
  frequency: z.string(), // "1-0-1"
  timing: z.enum(['BEFORE_FOOD', 'AFTER_FOOD', 'ANY']),
  durationDays: z.number().int().positive(),
  instructionsEn: z.string().nullish(),
  allowedAlternatives: z.array(z.string()).default([]),
  unclear: z.boolean().default(false), // structurer flags unclear names/doses
});
export const RxDraftSchema = z.object({
  provisionalDiagnosis: z.string().nullish(),
  items: z.array(RxItemDraftSchema),
  adviceEn: z.string().nullish(),
  followUpDays: z.number().int().nullish(),
  dangerSigns: z.array(z.string()).default([]),
});
export type RxDraft = z.infer<typeof RxDraftSchema>;
