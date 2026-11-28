// OWNER: Garvit. Mark a doctor as verified after a registry check (GOV_ADMIN only, audited).
import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { requireRole } from '@/lib/auth';
import { audit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

/**
 * Registry check is MOCKED for the demo.
 * TODO: integrate India's Healthcare Professionals Registry (HPR, under ABDM) to confirm the
 * registration number and council before verifying.
 */
async function registryCheck(doctor: { registrationNumber: string; council: string }) {
  return {
    ok: true,
    source: 'mock',
    message: 'Registry check: mock OK',
    checked: { registrationNumber: doctor.registrationNumber, council: doctor.council },
  };
}

export async function PATCH(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole('GOV_ADMIN');
  if (auth instanceof Response) return auth;

  const { id } = await params;
  const doctor = await prisma.doctor.findUnique({
    where: { id },
    select: { id: true, verified: true, registrationNumber: true, council: true },
  });
  if (!doctor) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

  const check = await registryCheck(doctor);
  if (!check.ok) return NextResponse.json({ error: 'REGISTRY_CHECK_FAILED', registryCheck: check }, { status: 422 });

  if (!doctor.verified) {
    await prisma.doctor.update({ where: { id }, data: { verified: true } });
    await audit(auth.session, 'DOCTOR_VERIFIED', 'Doctor', id, {
      registrationNumber: doctor.registrationNumber,
      registryCheck: check.source,
    });
  }
  return NextResponse.json({ ok: true, verified: true, registryCheck: check });
}
