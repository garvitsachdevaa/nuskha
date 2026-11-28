import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { ACTIVE_STATUSES } from '@nuskha/domain';
import { withKeyHandling } from '@/lib/api';
import { resolveDoctorId } from '../_lib/doctor-auth';

export const dynamic = 'force-dynamic';

const URGENCY_ORDER = { EMERGENCY: 0, PRIORITY: 1, ROUTINE: 2 } as const;

// GET /api/doctor/queue: the doctor's active cases, EMERGENCY first, then by SLA due time.
// Patient data is minimal here: first name + age only.
export const GET = withKeyHandling(async (req: Request) => {
  const auth = resolveDoctorId(req);
  if ('error' in auth) return auth.error;
  const { doctorId } = auth;

  const cases = await prisma.case.findMany({
    where: { assignedDoctorId: doctorId, status: { in: [...ACTIVE_STATUSES] } },
    include: {
      patient: { select: { name: true, age: true } },
      session: { select: { booth: { select: { name: true } } } },
      accessGrants: {
        where: { doctorId, revokedAt: null },
        orderBy: { expiresAt: 'desc' },
        take: 1,
        select: { expiresAt: true },
      },
    },
  });

  const items = cases
    .map((c) => ({
      caseId: c.id,
      urgency: c.urgency,
      status: c.status,
      chiefComplaint: c.chiefComplaintEn,
      specialtyRequired: c.specialtyRequired,
      patient: { firstName: c.patient.name.trim().split(/\s+/)[0] ?? '', age: c.patient.age },
      boothName: c.session.booth.name,
      assignedAt: c.assignedAt?.toISOString() ?? null,
      slaDueAt: c.slaDueAt?.toISOString() ?? null,
      openedAt: c.openedAt?.toISOString() ?? null,
      accessExpiresAt: c.accessGrants[0]?.expiresAt.toISOString() ?? null,
    }))
    .sort(
      (a, b) =>
        URGENCY_ORDER[a.urgency] - URGENCY_ORDER[b.urgency] ||
        (a.slaDueAt ?? '9999').localeCompare(b.slaDueAt ?? '9999'),
    );

  // R11: case data reads are audit-logged. (Switch to G5's audit() helper once it lands.)
  await prisma.auditLog.create({
    data: {
      actorType: 'doctor',
      actorId: doctorId,
      action: 'doctor.queue.read',
      entity: 'Case',
      meta: { caseIds: items.map((i) => i.caseId) },
    },
  });

  return NextResponse.json({ items });
});
