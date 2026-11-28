import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@nuskha/db';
import { withKeyHandling } from '@/lib/api';
import { guard, transition } from '../_shared';

export const dynamic = 'force-dynamic';

const Body = z.object({
  phone: z.string().min(6).max(20),
  patientId: z.string().optional(),
  name: z.string().min(1).optional(),
  age: z.number().int().min(0).max(130).optional(),
  sex: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
  forWhom: z.enum(['SELF', 'FAMILY']).default('SELF'),
  confirmed: z.boolean().optional(),
});

export const POST = withKeyHandling(
  async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
    const { phone, patientId, name, age, sex, forWhom, confirmed } = parsed.data;

    // 1. Operator picked an existing patient from an earlier `choices` response.
    if (patientId) {
      const existing = await prisma.patient.findUnique({ where: { id: patientId } });
      if (!existing) return NextResponse.json({ error: 'PATIENT_NOT_FOUND' }, { status: 404 });
      const updated = await transition(id, g.session.state, 'CHIEF_COMPLAINT', {
        patientId: existing.id,
        context: {
          ...g.ctx,
          identify: {
            phone,
            name: existing.name,
            age: existing.age,
            sex: existing.sex as 'MALE' | 'FEMALE' | 'OTHER',
            forWhom,
          },
        },
      });
      return NextResponse.json({ ok: true, state: updated.state, patientId: existing.id });
    }

    // 2. Look up by phone.
    const matches = await prisma.patient.findMany({
      where: { phone },
      select: { id: true, name: true, age: true },
      orderBy: { createdAt: 'asc' },
    });
    if (matches.length > 1) {
      return NextResponse.json({ choices: matches }); // don't change state yet
    }
    let linked = matches[0] ?? null;

    // 3. Create a new patient if nobody answers to this phone.
    if (!linked) {
      if (!name || age === undefined || !sex) {
        return NextResponse.json(
          { error: 'IDENTIFY_INCOMPLETE', reasons: ['name', 'age', 'sex'] },
          { status: 400 },
        );
      }
      if (!confirmed) {
        return NextResponse.json({ error: 'NOT_READ_BACK_CONFIRMED' }, { status: 400 });
      }
      const booth = await prisma.booth.findUnique({
        where: { id: g.session.boothId },
        select: { state: true, district: true },
      });
      linked = await prisma.patient.create({
        data: {
          phone,
          name,
          age,
          sex,
          preferredLanguage: g.session.language ?? 'hi-IN',
          district: booth?.district ?? 'Unknown',
          state: booth?.state ?? 'Unknown',
        },
        select: { id: true, name: true, age: true },
      });
    }

    const updated = await transition(id, g.session.state, 'CHIEF_COMPLAINT', {
      patientId: linked.id,
      context: {
        ...g.ctx,
        identify: {
          phone,
          name: name ?? linked.name,
          age: age ?? linked.age,
          ...(sex ? { sex } : {}),
          forWhom,
        },
      },
    });
    return NextResponse.json({ ok: true, state: updated.state, patientId: linked.id });
  },
);
