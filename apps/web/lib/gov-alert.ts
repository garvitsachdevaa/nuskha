// OWNER: Garvit. Body of PATCH /api/gov/alerts/[id]. Confirming or dismissing a signal is a
// public-health decision, so it must carry a written reason (audited with the alert).
import { z } from 'zod';

export const AlertPatch = z
  .object({
    status: z.enum(['UNDER_REVIEW', 'CONFIRMED', 'DISMISSED']),
    notes: z.string().max(2000).optional(),
  })
  .refine((b) => b.status === 'UNDER_REVIEW' || (b.notes?.trim().length ?? 0) > 0, {
    message: 'A reason is required to confirm or dismiss',
    path: ['notes'],
  });
