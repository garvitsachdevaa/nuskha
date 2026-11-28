import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { withKeyHandling } from '@/lib/api';
import { guard } from '../_shared';

export const dynamic = 'force-dynamic';

/**
 * Operator marks the patient as having left the booth. If there is a case for this
 * session it goes to status PATIENT_LEFT so Abhinav's call flow can follow up on the phone.
 * The session itself is closed (endedAt set) but its state is left as-is so audit stays accurate.
 */
export const POST = withKeyHandling(
  async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;

    const existingCase = await prisma.case.findUnique({
      where: { sessionId: id },
      select: { id: true },
    });
    if (existingCase) {
      await prisma.case.update({
        where: { id: existingCase.id },
        data: { status: 'PATIENT_LEFT' },
      });
    }

    await prisma.boothSession.update({
      where: { id },
      data: { endedAt: new Date() },
    });

    return NextResponse.json({
      ok: true,
      sessionId: id,
      caseUpdated: Boolean(existingCase),
    });
  },
);
