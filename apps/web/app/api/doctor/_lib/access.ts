import { prisma } from '@nuskha/db';
import { accessStateFrom, type AccessState } from './access-state';

// TEMPORARY bridge until Garvit's G6 (packages/domain/src/access.ts) lands. Same semantics as the
// G6 spec, so the swap is: canAccessCase/requestAccess imported from '@nuskha/domain'.

const graceMinutes = () => Number(process.env.ACCESS_GRACE_MINUTES) || 30;

export async function caseAccessState(doctorId: string, caseId: string, now = new Date()): Promise<AccessState> {
  const grants = await prisma.accessGrant.findMany({
    where: { caseId, doctorId },
    select: { expiresAt: true, revokedAt: true },
  });
  return accessStateFrom(grants, now, graceMinutes());
}

export async function canAccessCase(doctorId: string, caseId: string): Promise<boolean> {
  return (await caseAccessState(doctorId, caseId)).state === 'ACTIVE';
}

/**
 * G6 spec: creates a pending CONSENT CallLog. Abhinav's call engine (A6) voices it
 * ("Dr. X wants to see your records again… Press 1 to allow") and on accept calls grantAccess.
 * Idempotent: an already-queued request for the same case + doctor is reused.
 */
export async function requestAccess(caseId: string, doctorId: string): Promise<{ callId: string; created: boolean }> {
  const c = await prisma.case.findUniqueOrThrow({
    where: { id: caseId },
    select: { patientId: true, patient: { select: { preferredLanguage: true } } },
  });
  const pending = await prisma.callLog.findMany({
    where: { patientId: c.patientId, type: 'CONSENT', relatedId: caseId, status: 'QUEUED' },
    select: { id: true, script: true },
  });
  const mine = pending.find((p) => (p.script as { doctorId?: string } | null)?.doctorId === doctorId);
  if (mine) return { callId: mine.id, created: false };

  const call = await prisma.callLog.create({
    data: {
      patientId: c.patientId,
      type: 'CONSENT',
      language: c.patient.preferredLanguage,
      status: 'QUEUED',
      relatedId: caseId,
      // Placeholder until A6 builds the real script from this request.
      script: { kind: 'CONSENT_REQUEST', pending: true, caseId, doctorId },
    },
  });
  return { callId: call.id, created: true };
}
