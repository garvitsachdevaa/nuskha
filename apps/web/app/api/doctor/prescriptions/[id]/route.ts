import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma, type Prisma } from '@nuskha/db';
import { FREQUENCY_RE, matchMedicine } from '@nuskha/domain';
import { withKeyHandling } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requireDoctor } from '../../_lib/doctor-auth';
import { authorizeRx, metaJson, readMeta, rxInclude, toRxView } from '../../_lib/rx';

export const dynamic = 'force-dynamic';

const text = (max: number) => z.string().trim().max(max);
const optText = (max: number) => text(max).nullish().transform((v) => (v ? v : null));

const ItemSchema = z.object({
  id: z.string().optional(),
  medicineGeneric: text(120).min(1),
  medicineBrand: optText(80),
  strength: optText(40),
  form: optText(40),
  dose: text(60).min(1),
  frequency: z.string().regex(FREQUENCY_RE),
  timing: z.enum(['BEFORE_FOOD', 'AFTER_FOOD', 'ANY']),
  durationDays: z.number().int().min(1).max(365),
  instructionsEn: optText(300),
  allowedAlternatives: z.array(text(80).min(1)).max(5).default([]),
  confirmedByDoctor: z.boolean(),
});

const BodySchema = z.object({
  provisionalDiagnosis: optText(300),
  adviceEn: optText(1000),
  followUpDays: z.number().int().min(1).max(365).nullish().transform((v) => v ?? null),
  dangerSigns: z.array(text(160).min(1)).max(12).default([]),
  items: z.array(ItemSchema).max(20),
});

// PUT /api/doctor/prescriptions/[id]: save the doctor's edits to a DRAFT. Categories are always
// recomputed from medicines.json (never trusted from the client). Confirming a row clears "unclear".
export const PUT = withKeyHandling(async (req: Request, ctx: RouteContext<'/api/doctor/prescriptions/[id]'>) => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const rx = await authorizeRx(auth.doctorId, id);
  if (rx instanceof Response) return rx;
  if (rx.status !== 'DRAFT') return NextResponse.json({ error: 'ALREADY_SIGNED' }, { status: 409 });

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT', issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  const body = parsed.data;

  const meta = readMeta(rx);
  const existingIds = new Set(rx.items.map((i) => i.id));

  await prisma.$transaction(async (tx) => {
    const keep: string[] = [];
    const unclear: string[] = [];
    for (const it of body.items) {
      const match = matchMedicine(it.medicineBrand) ?? matchMedicine(it.medicineGeneric);
      const data = {
        medicineGeneric: it.medicineGeneric,
        medicineBrand: it.medicineBrand,
        strength: it.strength,
        form: it.form,
        dose: it.dose,
        frequency: it.frequency,
        timing: it.timing,
        durationDays: it.durationDays,
        instructionsEn: it.instructionsEn,
        allowedAlternatives: it.allowedAlternatives,
        category: match?.medicine.category ?? null,
        confirmedByDoctor: it.confirmedByDoctor,
      };
      const row =
        it.id && existingIds.has(it.id)
          ? await tx.prescriptionItem.update({ where: { id: it.id }, data })
          : await tx.prescriptionItem.create({ data: { ...data, prescriptionId: rx.id } });
      keep.push(row.id);
      if (!it.confirmedByDoctor && it.id && meta.draft.unclearItemIds.includes(it.id)) unclear.push(row.id);
    }
    await tx.prescriptionItem.deleteMany({ where: { prescriptionId: rx.id, id: { notIn: keep } } });
    await tx.prescription.update({
      where: { id: rx.id },
      data: {
        provisionalDiagnosis: body.provisionalDiagnosis,
        adviceEn: body.adviceEn,
        followUpDays: body.followUpDays,
        dangerSigns: body.dangerSigns as Prisma.InputJsonValue,
        callScript: metaJson({ ...meta, draft: { ...meta.draft, unclearItemIds: unclear } }),
      },
    });
  });

  await audit(auth.session, 'prescription.update', 'Prescription', rx.id, {
    items: body.items.length,
    confirmed: body.items.filter((i) => i.confirmedByDoctor).length,
  });
  const fresh = await prisma.prescription.findUniqueOrThrow({ where: { id: rx.id }, include: rxInclude });
  return NextResponse.json({ prescription: toRxView(fresh) });
});
