// OWNER: Garvit. Patient's view of who can see their records (R11), for the PWA (G9).
import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { accessGraceMinutes, type AccessRequestScript } from '@nuskha/domain';
import { requireRole } from '@/lib/auth';
import { audit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireRole('PATIENT');
  if (auth instanceof Response) return auth;
  if (auth.session.kind !== 'patient') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const patientId = auth.session.patientId;

  const cutoff = new Date(Date.now() - accessGraceMinutes() * 60_000);
  const grants = await prisma.accessGrant.findMany({
    where: { case: { patientId }, revokedAt: null, expiresAt: { gt: cutoff } },
    include: {
      doctor: { select: { name: true, specialties: true } },
      case: { select: { id: true, chiefComplaintEn: true, createdAt: true } },
    },
    orderBy: { expiresAt: 'desc' },
  });

  const calls = await prisma.callLog.findMany({
    where: { patientId, type: 'CONSENT', status: { in: ['QUEUED', 'RINGING'] } },
    orderBy: { createdAt: 'desc' },
  });
  const requests = calls
    .map((c) => ({ c, s: c.script as Partial<AccessRequestScript> }))
    .filter(({ s }) => s?.kind === 'ACCESS_REQUEST')
    .map(({ c, s }) => ({ callId: c.id, caseId: s.caseId, doctorName: s.doctorName, requestedAt: c.createdAt }));

  await audit(auth.session, 'READ', 'AccessGrant', undefined, { list: 'own', count: grants.length });

  return NextResponse.json({
    grants: grants.map((g) => ({
      id: g.id,
      caseId: g.caseId,
      doctorName: g.doctor.name,
      specialties: g.doctor.specialties,
      visit: { date: g.case.createdAt, complaint: g.case.chiefComplaintEn },
      grantedAt: g.grantedAt,
      expiresAt: g.expiresAt,
    })),
    requests,
  });
}
