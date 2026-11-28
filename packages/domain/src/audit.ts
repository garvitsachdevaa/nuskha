// Domain-level audit helper (R11). apps/web/lib/audit.ts maps a web Session onto this.
import { prisma, type Prisma } from '@nuskha/db';

export type AuditActor = { actorType: string; actorId?: string | null };

export async function auditLog(
  actor: AuditActor,
  action: string,
  entity: string,
  entityId?: string | null,
  meta?: Prisma.InputJsonValue,
): Promise<void> {
  await prisma.auditLog.create({
    data: {
      actorType: actor.actorType,
      actorId: actor.actorId ?? null,
      action,
      entity,
      entityId: entityId ?? null,
      ...(meta !== undefined ? { meta } : {}),
    },
  });
}

export const SYSTEM: AuditActor = { actorType: 'SYSTEM' };
