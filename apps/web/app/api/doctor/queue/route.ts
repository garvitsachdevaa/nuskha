import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { ACTIVE_STATUSES } from '@nuskha/domain';
import { withKeyHandling } from '@/lib/api';
import { requireDoctor } from '../_lib/doctor-auth';
import { audit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

const URGENCY_ORDER = { EMERGENCY: 0, PRIORITY: 1, ROUTINE: 2 } as const;

// GET /api/doctor/queue: the doctor's active cases, EMERGENCY first, then by SLA due time.
// Patient data is minimal here: first name, age, sex and language (from the patient record).
export const GET = withKeyHandling(async () => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const { doctorId } = auth;

  const cases = await prisma.case.findMany({
    where: { assignedDoctorId: doctorId, status: { in: [...ACTIVE_STATUSES] } },
    include: {
      patient: { select: { name: true, age: true, sex: true, preferredLanguage: true } },
      session: { select: { language: true, booth: { select: { name: true } } } },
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
      patient: { firstName: c.patient.name.trim().split(/\s+/)[0] ?? '', age: c.patient.age, sex: c.patient.sex, language: c.session.language ?? c.patient.preferredLanguage },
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

  // R11: case data reads are audit-logged.
  await audit(auth.session, 'doctor.queue.read', 'Case', undefined, { caseIds: items.map((i) => i.caseId) });

  return NextResponse.json({ items });
});
