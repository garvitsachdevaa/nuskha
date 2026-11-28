import { prisma, type Prisma } from '@nuskha/db';

// TEMPORARY until G5's `audit()` (apps/web/lib/audit.ts) is on this branch. R11: every read of
// case data and every privileged change is logged. After G5: `audit(r.session, action, entity, id, meta)`.
export async function auditDoctor(
  doctorId: string,
  action: string,
  entity: string,
  entityId?: string,
  meta?: Prisma.InputJsonValue,
): Promise<void> {
  await prisma.auditLog.create({
    data: {
      actorType: 'DOCTOR',
      actorId: doctorId,
      action,
      entity,
      entityId: entityId ?? null,
      ...(meta !== undefined ? { meta } : {}),
    },
  });
}
