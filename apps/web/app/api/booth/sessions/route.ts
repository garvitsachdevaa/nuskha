import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { emptyContext } from '@nuskha/domain';
import { requireRole } from '@/lib/auth';
import { withKeyHandling } from '@/lib/api';

export const dynamic = 'force-dynamic';

// Create a booth session for the logged-in operator. Body is {} for now.
export const POST = withKeyHandling(async () => {
  const auth = await requireRole('OPERATOR');
  if (auth instanceof Response) return auth;
  if (auth.session.kind !== 'staff' || !auth.session.boothId) {
    return NextResponse.json({ error: 'NO_BOOTH' }, { status: 403 });
  }
  const session = await prisma.boothSession.create({
    data: {
      boothId: auth.session.boothId,
      operatorId: auth.session.userId,
      state: 'LANGUAGE_SELECT',
      context: emptyContext() as unknown as object,
    },
    select: { id: true, state: true },
  });
  return NextResponse.json({ id: session.id, state: session.state });
});
