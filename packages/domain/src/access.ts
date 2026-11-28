// Time-bound doctor access to a case (R11).
// Records are NEVER deleted: expiry and revocation only gate access. Every change is audit-logged.
import { prisma, type AccessGrant } from '@nuskha/db';
import { auditLog, SYSTEM, type AuditActor } from './audit';

function envNumber(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
export const accessHours = () => envNumber('ACCESS_HOURS', 24);
export const accessGraceMinutes = () => envNumber('ACCESS_GRACE_MINUTES', 30);

/** Give a doctor access to a case for ACCESS_HOURS (default 24 h) from now. */
export async function grantAccess(
  caseId: string,
  doctorId: string,
  reason: string,
  actor: AuditActor = SYSTEM,
): Promise<AccessGrant> {
  const now = new Date();
  const grant = await prisma.accessGrant.create({
    data: { caseId, doctorId, reason, grantedAt: now, expiresAt: new Date(now.getTime() + accessHours() * 3_600_000) },
  });
  await auditLog(actor, 'ACCESS_GRANTED', 'AccessGrant', grant.id, { caseId, doctorId, reason });
  return grant;
}

/**
 * True if the doctor holds a non-revoked grant whose expiry + ACCESS_GRACE_MINUTES is still ahead.
 * The grace period lets a doctor finish a review that was already open when access expired.
 */
export async function canAccessCase(doctorId: string, caseId: string, now: Date = new Date()): Promise<boolean> {
  const cutoff = new Date(now.getTime() - accessGraceMinutes() * 60_000); // expiresAt + grace > now
  const grant = await prisma.accessGrant.findFirst({
    where: { caseId, doctorId, revokedAt: null, expiresAt: { gt: cutoff } },
    select: { id: true },
  });
  return grant !== null;
}

/** The doctor's current grant for a case (for the "access expires in…" timer), or null. */
export async function activeGrant(doctorId: string, caseId: string, now: Date = new Date()) {
  const cutoff = new Date(now.getTime() - accessGraceMinutes() * 60_000);
  return prisma.accessGrant.findFirst({
    where: { caseId, doctorId, revokedAt: null, expiresAt: { gt: cutoff } },
    orderBy: { expiresAt: 'desc' },
  });
}

/** Patient revokes a grant on one of their own cases. Returns false if it isn't theirs. */
export async function revokeAccess(grantId: string, patientId: string): Promise<boolean> {
  const grant = await prisma.accessGrant.findUnique({
    where: { id: grantId },
    include: { case: { select: { patientId: true } } },
  });
  if (!grant || grant.case.patientId !== patientId) return false;
  if (!grant.revokedAt) {
    await prisma.accessGrant.update({ where: { id: grantId }, data: { revokedAt: new Date() } });
    await auditLog({ actorType: 'PATIENT', actorId: patientId }, 'ACCESS_REVOKED', 'AccessGrant', grantId, {
      caseId: grant.caseId,
      doctorId: grant.doctorId,
    });
  }
  return true;
}

/** Patient's own view: doctors who can currently see their records + pending re-access requests. */
export async function patientAccessList(patientId: string, now: Date = new Date()) {
  const cutoff = new Date(now.getTime() - accessGraceMinutes() * 60_000);
  const [grants, calls] = await Promise.all([
    prisma.accessGrant.findMany({
      where: { case: { patientId }, revokedAt: null, expiresAt: { gt: cutoff } },
      include: {
        doctor: { select: { name: true, specialties: true } },
        case: { select: { createdAt: true, chiefComplaintEn: true } },
      },
      orderBy: { expiresAt: 'desc' },
    }),
    prisma.callLog.findMany({
      where: { patientId, type: 'CONSENT', status: { in: ['QUEUED', 'RINGING'] } },
      orderBy: { createdAt: 'desc' },
    }),
  ]);
  return {
    grants: grants.map((g) => ({
      id: g.id,
      caseId: g.caseId,
      doctorName: g.doctor.name,
      specialties: g.doctor.specialties,
      visit: { date: g.case.createdAt, complaint: g.case.chiefComplaintEn },
      grantedAt: g.grantedAt,
      expiresAt: g.expiresAt,
    })),
    requests: calls
      .map((c) => ({ c, s: c.script as Partial<AccessRequestScript> }))
      .filter(({ s }) => s?.kind === 'ACCESS_REQUEST')
      .map(({ c, s }) => ({ callId: c.id, caseId: s.caseId, doctorName: s.doctorName, requestedAt: c.createdAt })),
  };
}

export type AccessRequestScript = {
  kind: 'ACCESS_REQUEST';
  caseId: string;
  doctorId: string;
  doctorName: string;
};

/**
 * A doctor whose access expired asks the patient again. Creates a pending CONSENT CallLog
 * (Abhinav's call engine voices it; the patient app can also answer it). Re-uses an open request.
 */
export async function requestAccess(caseId: string, doctorId: string) {
  const c = await prisma.case.findUniqueOrThrow({
    where: { id: caseId },
    include: { patient: { select: { id: true, preferredLanguage: true } } },
  });
  const doctor = await prisma.doctor.findUniqueOrThrow({ where: { id: doctorId }, select: { name: true } });

  const open = await prisma.callLog.findMany({
    where: { patientId: c.patientId, type: 'CONSENT', relatedId: caseId, status: { in: ['QUEUED', 'RINGING'] } },
  });
  const existing = open.find((call) => (call.script as Partial<AccessRequestScript>)?.doctorId === doctorId);
  if (existing) return existing;

  const script: AccessRequestScript = { kind: 'ACCESS_REQUEST', caseId, doctorId, doctorName: doctor.name };
  const call = await prisma.callLog.create({
    data: {
      patientId: c.patientId,
      type: 'CONSENT',
      language: c.patient.preferredLanguage,
      status: 'QUEUED',
      script,
      relatedId: caseId,
    },
  });
  await auditLog({ actorType: 'DOCTOR', actorId: doctorId }, 'ACCESS_REQUESTED', 'Case', caseId, { callId: call.id });
  return call;
}

/**
 * Patient answers an access request (by phone keypad, voice or the patient app).
 * Accept → new grant. Either way the request is closed. Returns null if not theirs / not open.
 */
export async function answerAccessRequest(callId: string, patientId: string, accept: boolean) {
  const call = await prisma.callLog.findUnique({ where: { id: callId } });
  const script = call?.script as Partial<AccessRequestScript> | undefined;
  if (!call || call.patientId !== patientId || call.type !== 'CONSENT' || script?.kind !== 'ACCESS_REQUEST') {
    return null;
  }
  if (!['QUEUED', 'RINGING', 'ANSWERED'].includes(call.status)) return null;

  await prisma.callLog.update({
    where: { id: callId },
    data: {
      status: 'COMPLETED',
      endedAt: new Date(),
      responses: [{ accept, at: new Date().toISOString() }],
    },
  });
  const actor = { actorType: 'PATIENT', actorId: patientId };
  if (!accept) {
    await auditLog(actor, 'ACCESS_REQUEST_DECLINED', 'Case', script.caseId, { callId });
    return { accepted: false as const };
  }
  const grant = await grantAccess(script.caseId!, script.doctorId!, 'patient re-consent', actor);
  return { accepted: true as const, grant };
}
