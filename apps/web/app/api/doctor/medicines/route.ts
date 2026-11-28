import { NextResponse } from 'next/server';
import { searchMedicines } from '@nuskha/domain';
import type { MedicineOption } from '@/components/doctor/types';
import { withKeyHandling } from '@/lib/api';
import { requireDoctor } from '../_lib/doctor-auth';

export const dynamic = 'force-dynamic';

// GET /api/doctor/medicines?q=pan: medicine search over medicines.json (manual entry; no keys needed).
export const GET = withKeyHandling(async (req: Request) => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const q = (new URL(req.url).searchParams.get('q') ?? '').slice(0, 60);
  const items: MedicineOption[] = searchMedicines(q, 15);
  return NextResponse.json({ items });
});
