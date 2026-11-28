import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { canAccessCase } from '@nuskha/domain';
import { withKeyHandling } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requireDoctor } from '../../../_lib/doctor-auth';
import { patientAtBooth, toQaItem } from '../../../_lib/qa';

export const dynamic = 'force-dynamic';

// GET /api/doctor/cases/[id]/qa: the cross-question thread (Ask-AI + Ask-patient), oldest first.
export const GET = withKeyHandling(async (_req: Request, ctx: RouteContext<'/api/doctor/cases/[id]/qa'>) => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  if (!(await canAccessCase(auth.doctorId, id))) {
    return NextResponse.json({ error: 'ACCESS_EXPIRED', reason: 'ACCESS_EXPIRED' }, { status: 403 });
  }
  const [qas, booth] = await Promise.all([
    prisma.caseQA.findMany({ where: { caseId: id }, orderBy: { createdAt: 'asc' } }),
    patientAtBooth(id),
  ]);
  await audit(auth.session, 'case.qa.read', 'Case', id);
  return NextResponse.json({ items: qas.map((q) => toQaItem(q, booth.present)), patientAtBooth: booth.present });
});
