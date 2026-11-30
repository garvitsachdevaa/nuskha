import { NextResponse } from 'next/server';
import { prisma, type BoothSession } from '@nuskha/db';
import { requireRole } from '@/lib/auth';
import {
  assertTransition,
  readContext,
  type BoothContext,
  type State,
} from '@nuskha/domain';

/**
 * Standard preamble for every booth sub-route:
 *   const g = await guard(id);
 *   if ('response' in g) return g.response;
 *   const { session, ctx } = g;
 */
export async function guard(
  id: string,
): Promise<{ response: Response } | { session: BoothSession; ctx: BoothContext }> {
  const auth = await requireRole('OPERATOR');
  if (auth instanceof Response) return { response: auth };
  if (auth.session.kind !== 'staff' || !auth.session.boothId) {
    return { response: NextResponse.json({ error: 'NO_BOOTH' }, { status: 403 }) };
  }
  const session = await prisma.boothSession.findUnique({ where: { id } });
  if (!session) return { response: NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 }) };
  if (session.boothId !== auth.session.boothId) {
    return { response: NextResponse.json({ error: 'WRONG_BOOTH' }, { status: 403 }) };
  }
  return { session, ctx: readContext(session.context) };
}

export async function transition(id: string, from: State, to: State, patch?: {
  language?: string | null;
  patientId?: string | null;
  emergency?: boolean;
  endedAt?: Date | null;
  context?: BoothContext;
}) {
  assertTransition(from, to);
  const data: Record<string, unknown> = { state: to };
  if (patch?.language !== undefined) data['language'] = patch.language;
  if (patch?.patientId !== undefined) data['patientId'] = patch.patientId;
  if (patch?.emergency !== undefined) data['emergency'] = patch.emergency;
  if (patch?.endedAt !== undefined) data['endedAt'] = patch.endedAt;
  if (patch?.context !== undefined) data['context'] = patch.context as unknown as object;
  return prisma.boothSession.update({ where: { id }, data });
}

/** The patient's sex and age, for translations that address them (gendered verbs, child vs adult). */
export async function addresseeOf(session: { patientId: string | null }) {
  if (!session.patientId) return undefined;
  const p = await prisma.patient.findUnique({ where: { id: session.patientId }, select: { sex: true, age: true } });
  return p ? { sex: p.sex as 'MALE' | 'FEMALE' | 'OTHER', age: p.age } : undefined;
}
