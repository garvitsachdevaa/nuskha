// OWNER: Garvit. Aggregated radar cells for the map (R13: k_min suppression, no identifiers).
// GET /api/gov/radar?window=7&cluster=FEVER_RASH&district=Nalgonda
import { NextResponse } from 'next/server';
import { radarCells, isRadarCluster } from '@nuskha/domain';
import { requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const WINDOWS = [7, 14, 30];

export async function GET(req: Request) {
  const auth = await requireRole('GOV_ADMIN', 'SURVEILLANCE_OFFICER');
  if (auth instanceof Response) return auth;

  const q = new URL(req.url).searchParams;
  const w = Number(q.get('window'));
  const cluster = q.get('cluster') ?? undefined;
  if (cluster && !isRadarCluster(cluster)) return NextResponse.json({ error: 'INVALID_CLUSTER' }, { status: 400 });

  const result = await radarCells({
    windowDays: WINDOWS.includes(w) ? w : undefined,
    cluster,
    district: q.get('district') ?? undefined,
  });
  return NextResponse.json(result);
}
