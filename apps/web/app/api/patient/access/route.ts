// OWNER: Garvit. Patient's view of who can see their records (R11), for the PWA (G9).
import { NextResponse } from 'next/server';
import { patientAccessList } from '@nuskha/domain';
import { requirePatient } from '@/lib/auth';
import { audit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requirePatient();
  if (auth instanceof Response) return auth;
  const list = await patientAccessList(auth.patientId);
  await audit({ kind: 'patient', patientId: auth.patientId }, 'READ', 'AccessGrant', undefined, {
    list: 'own',
    count: list.grants.length,
  });
  return NextResponse.json(list);
}
