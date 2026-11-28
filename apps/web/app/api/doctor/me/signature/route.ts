import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { withKeyHandling } from '@/lib/api';
import { audit } from '@/lib/audit';
import { saveFile } from '@/lib/storage';
import { requireDoctor } from '../../_lib/doctor-auth';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 300 * 1024;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

// POST /api/doctor/me/signature { dataUrl: "data:image/png;base64,..." }: the doctor's signature image
// (drawn once in the editor). Required to sign prescriptions (R9).
export const POST = withKeyHandling(async (req: Request) => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const body = (await req.json().catch(() => null)) as { dataUrl?: unknown } | null;
  const m = typeof body?.dataUrl === 'string' ? /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(body.dataUrl) : null;
  if (!m) return NextResponse.json({ error: 'INVALID_IMAGE' }, { status: 400 });
  const buf = Buffer.from(m[1]!, 'base64');
  if (buf.length === 0 || buf.length > MAX_BYTES || !buf.subarray(0, 4).equals(PNG_MAGIC)) {
    return NextResponse.json({ error: 'INVALID_IMAGE' }, { status: 400 });
  }
  const url = await saveFile(buf, 'png', 'signatures');
  await prisma.doctor.update({ where: { id: auth.doctorId }, data: { signatureUrl: url } });
  await audit(auth.session, 'doctor.signature.update', 'Doctor', auth.doctorId);
  return NextResponse.json({ signatureUrl: url });
});
