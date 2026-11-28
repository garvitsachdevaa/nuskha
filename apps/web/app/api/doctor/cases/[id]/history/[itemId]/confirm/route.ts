import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { withKeyHandling } from '@/lib/api';
import { requireDoctor } from '../../../../../_lib/doctor-auth';
import { auditDoctor } from '../../../../../_lib/audit';
import { canAccessCase } from '../../../../../_lib/access';

export const dynamic = 'force-dynamic';

// POST /api/doctor/cases/[id]/history/[itemId]/confirm: the doctor confirms a history item that
// was proposed from a report; its source becomes DOCTOR.
export const POST = withKeyHandling(
  async (req: Request, ctx: RouteContext<'/api/doctor/cases/[id]/history/[itemId]/confirm'>) => {
    const auth = requireDoctor(req);
    if (auth instanceof Response) return auth;
    const { id, itemId } = await ctx.params;

    if (!(await canAccessCase(auth.doctorId, id))) {
      return NextResponse.json({ error: 'ACCESS_EXPIRED', reason: 'ACCESS_EXPIRED' }, { status: 403 });
    }
    const [c, item] = await Promise.all([
      prisma.case.findUnique({ where: { id }, select: { patientId: true } }),
      prisma.medicalHistoryItem.findUnique({ where: { id: itemId } }),
    ]);
    if (!c || !item || item.patientId !== c.patientId) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }
    if (item.source === 'DOCTOR') return NextResponse.json({ id: item.id, source: item.source });

    const updated = await prisma.medicalHistoryItem.update({
      where: { id: itemId },
      data: { source: 'DOCTOR' },
      select: { id: true, source: true },
    });
    await auditDoctor(auth.doctorId, 'history.confirm', 'MedicalHistoryItem', itemId, {
      caseId: id,
      previousSource: item.source,
      sourceRef: item.sourceRef,
    });
    return NextResponse.json(updated);
  },
);
