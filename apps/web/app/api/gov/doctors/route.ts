// OWNER: Garvit. Doctor registry: list + add (GOV_ADMIN only). No patient data (R13).
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@nuskha/db';
import { LANGS, SPECIALTIES } from '@nuskha/contracts';
import { doctorRows } from '@nuskha/domain';
import { requireRole } from '@/lib/auth';
import { audit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireRole('GOV_ADMIN');
  if (auth instanceof Response) return auth;
  return NextResponse.json({ doctors: await doctorRows() });
}

const NewDoctor = z.object({
  name: z.string().trim().min(3).max(120),
  qualification: z.string().trim().min(2).max(200),
  registrationNumber: z.string().trim().min(3).max(60),
  council: z.string().trim().min(3).max(120),
  specialties: z.array(z.enum(SPECIALTIES)).min(1),
  languages: z.array(z.enum(LANGS)).min(1),
  phone: z
    .string()
    .trim()
    .regex(/^\d{10}$/, '10-digit phone')
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export async function POST(req: Request) {
  const auth = await requireRole('GOV_ADMIN');
  if (auth instanceof Response) return auth;

  const parsed = NewDoctor.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'INVALID_INPUT', reasons: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) },
      { status: 400 },
    );
  }
  const d = parsed.data;
  const duplicate = await prisma.doctor.findFirst({
    where: { registrationNumber: { equals: d.registrationNumber, mode: 'insensitive' } },
    select: { id: true },
  });
  if (duplicate) {
    return NextResponse.json({ error: 'DUPLICATE_REGISTRATION', reasons: ['Registration number already exists'] }, { status: 409 });
  }

  // New doctors start unverified and unavailable: they get no cases until a GOV_ADMIN verifies them.
  const doctor = await prisma.doctor.create({
    data: { ...d, phone: d.phone ?? null, verified: false, available: false },
    select: { id: true, name: true },
  });
  await audit(auth.session, 'DOCTOR_CREATED', 'Doctor', doctor.id, { registrationNumber: d.registrationNumber });
  return NextResponse.json({ doctor }, { status: 201 });
}
