import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@nuskha/db';
import { withKeyHandling } from '@/lib/api';
import { guard, transition } from '../_shared';

export const dynamic = 'force-dynamic';

const Body = z.object({
  phone: z.string().min(6).max(20).optional(),
  /** 14-digit ABHA number (dashes allowed). Used with `lookup`. */
  abha: z.string().max(20).optional(),
  /** Look up only: return the matching patients' details, don't link or move the session on. */
  lookup: z.boolean().optional(),
  patientId: z.string().optional(),
  name: z.string().min(1).optional(),
  age: z.number().int().min(0).max(130).optional(),
  sex: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
  forWhom: z.enum(['SELF', 'FAMILY']).default('SELF'),
  confirmed: z.boolean().optional(),
});

/**
 * The patient picked a language at the booth for this visit: remember it as their preferred language,
 * so the doctor's questions, the prescription explanation, calls and the patient app all follow it.
 */
async function rememberLanguage(patientId: string, language: string | null) {
  if (!language) return;
  await prisma.patient.updateMany({ where: { id: patientId, NOT: { preferredLanguage: language } }, data: { preferredLanguage: language } });
}

export const POST = withKeyHandling(
  async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
    const { phone: phoneIn, abha, lookup, patientId, name, age, sex, forWhom, confirmed } = parsed.data;

    // 0. Look up by ABHA number or phone: the details are shown to the patient to confirm (R6)
    //    before anything is linked. Consent was captured on the step before (R12).
    if (lookup) {
      const abhaDigits = abha?.replace(/\D/g, '');
      const where = abhaDigits ? { abhaId: abhaDigits } : phoneIn ? { phone: phoneIn } : null;
      if (!where) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
      const found = await prisma.patient.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        take: 6,
        select: {
          id: true, name: true, age: true, sex: true, village: true, abhaId: true,
          history: {
            where: { type: { in: ['CONDITION', 'MEDICATION', 'ALLERGY'] }, status: { in: ['ACTIVE', 'UNKNOWN'] } },
            select: { type: true, value: true },
            orderBy: { recordedAt: 'asc' },
          },
        },
      });
      const of = (h: { type: string; value: string }[], t: string) => h.filter((x) => x.type === t).map((x) => x.value);
      return NextResponse.json({
        patients: found.map(({ history, ...p }) => ({
          ...p,
          conditions: of(history, 'CONDITION'),
          medicines: of(history, 'MEDICATION'),
          allergies: of(history, 'ALLERGY'),
        })),
      });
    }

    // 1. Operator picked an existing patient (from `choices` or a confirmed look-up).
    if (patientId) {
      const existing = await prisma.patient.findUnique({ where: { id: patientId } });
      if (!existing) return NextResponse.json({ error: 'PATIENT_NOT_FOUND' }, { status: 404 });
      await rememberLanguage(existing.id, g.session.language);
      const phone = phoneIn ?? existing.phone;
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
    const phone = phoneIn;
    if (!phone) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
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

    await rememberLanguage(linked.id, g.session.language);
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
