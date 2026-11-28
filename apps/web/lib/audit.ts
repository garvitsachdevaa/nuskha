// Audit log (R11): call on EVERY read of case data, and on every privileged change.
import type { Prisma } from '@nuskha/db';
import { auditLog } from '@nuskha/domain';
import type { Session } from './session';

export type Actor = Session | { type: 'SYSTEM' | 'TELEPHONY' | 'PUBLIC'; id?: string };

function actorOf(a: Actor): { actorType: string; actorId: string | null } {
  if ('kind' in a) {
    return a.kind === 'patient'
      ? { actorType: 'PATIENT', actorId: a.patientId }
      : { actorType: a.role, actorId: a.userId };
  }
  return { actorType: a.type, actorId: a.id ?? null };
}

export async function audit(
  actor: Actor,
  action: string,
  entity: string,
  entityId?: string,
  meta?: Prisma.InputJsonValue,
): Promise<void> {
  await auditLog(actorOf(actor), action, entity, entityId, meta);
}
