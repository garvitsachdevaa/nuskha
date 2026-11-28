// OWNER: Garvit. Serves files saved with saveFile().
import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { canAccessCase } from '@nuskha/domain';
import { getSession, type Session } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { readStored, storedPath } from '@/lib/storage';

export const dynamic = 'force-dynamic';

/**
 * Medical reports: patient → only their own; doctor → only with an active AccessGrant (R11, audited);
 * operator → only reports uploaded at their own booth. Everyone else is refused.
 */
async function reportDenied(fileUrl: string, session: Session): Promise<Response | null> {
  const forbidden = NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  const report = await prisma.reportDoc.findFirst({
    where: { fileUrl },
    select: {
      id: true,
      patientId: true,
      session: { select: { boothId: true, case: { select: { id: true } } } },
    },
  });
  if (!report) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

  if (session.kind === 'patient') return report.patientId === session.patientId ? null : forbidden;

  if (session.role === 'DOCTOR' && session.doctorId) {
    // The report's own case, or (for reports uploaded outside a visit) any case of that patient.
    const caseIds = report.session?.case
      ? [report.session.case.id]
      : (await prisma.case.findMany({ where: { patientId: report.patientId }, select: { id: true } })).map((c) => c.id);
    for (const caseId of caseIds) {
      if (await canAccessCase(session.doctorId, caseId)) {
        await audit(session, 'READ', 'ReportDoc', report.id, { caseId });
        return null;
      }
    }
    return NextResponse.json({ error: 'ACCESS_EXPIRED' }, { status: 403 });
  }

  if (session.role === 'OPERATOR') {
    return session.boothId && report.session?.boothId === session.boothId ? null : forbidden;
  }
  return forbidden;
}

const TYPES: Record<string, string> = {
  wav: 'audio/wav', mp3: 'audio/mpeg', webm: 'audio/webm', ogg: 'audio/ogg', m4a: 'audio/mp4',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  pdf: 'application/pdf', json: 'application/json', txt: 'text/plain; charset=utf-8',
};

// Audio the phone simulator must play without a login (it's public in demo mode).
const AUDIO_FOLDERS = ['tts', 'utterances'];

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const parts = (await params).path;
  const rel = parts.join('/');
  if (!storedPath(rel)) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

  const folder = parts[0] ?? '';
  const session = await getSession();
  const demoMode = process.env.DEMO_MODE !== 'false';

  if (AUDIO_FOLDERS.includes(folder)) {
    if (!session && !demoMode) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  } else if (folder === 'reports') {
    if (!session) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
    const denied = await reportDenied(`/api/files/${rel}`, session);
    if (denied) return denied;
  } else if (!session) {
    return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  }

  let buf: Buffer;
  try {
    buf = await readStored(rel);
  } catch {
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  }
  const ext = rel.split('.').pop()?.toLowerCase() ?? '';
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'content-type': TYPES[ext] ?? 'application/octet-stream',
      'cache-control': 'private, max-age=3600',
      'x-content-type-options': 'nosniff',
    },
  });
}
