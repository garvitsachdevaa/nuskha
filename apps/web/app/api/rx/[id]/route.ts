import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { loadPrintable } from '../../../rx/_lib/print-data';

export const dynamic = 'force-dynamic';

// GET /api/rx/[id]: the signed prescription as JSON, for the booth operator of that case or its doctor.
// R4: 404 unless SIGNED. Patient-facing fields only (no AI considerations, R3).
export async function GET(_req: Request, ctx: RouteContext<'/api/rx/[id]'>) {
  const { id } = await ctx.params;
  const res = await loadPrintable(id, await getSession());
  if (!res.ok) {
    const error = res.status === 401 ? 'UNAUTHENTICATED' : res.status === 403 ? 'FORBIDDEN' : 'NOT_FOUND';
    return NextResponse.json({ error }, { status: res.status });
  }
  return NextResponse.json({ prescription: res.data, printUrl: `/rx/${id}/print` });
}
