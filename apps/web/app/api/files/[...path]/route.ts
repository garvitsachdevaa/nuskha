// OWNER: Garvit. Serves files saved with saveFile(). Every folder has an explicit access rule:
//
//   tts/            generated speech (prompts, call audio)  → anyone in demo mode (phone simulator), else any login
//   audio/, utterances/  booth recordings + replies (patient voice) → the booth's operator, a doctor with access
//                        to the case (audited), or the patient themself. Unlinked booth prompts → operators only.
//   reports/        medical reports → the patient, a doctor with access (audited), or the booth's operator
//   dictations/     doctor dictation audio → the prescribing doctor or a doctor with access to the case
//   signatures/     doctor signature images → booth operators and doctors (whoever can open a print page)
//   voice-consent/  doctor voice-clone consent recordings → only that doctor
//   anything else   → any logged-in user
import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { canAccessCase } from '@nuskha/domain';
import { getSessions, type Session } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { readStored, storedPath } from '@/lib/storage';

export const dynamic = 'force-dynamic';

const forbidden = () => NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
const notFound = () => NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

/** Doctor may read if they hold a live AccessGrant (R11). Audited. */
async function doctorMay(session: Session, caseId: string | null | undefined, entity: string, entityId: string) {
  if (session.kind !== 'staff' || session.role !== 'DOCTOR' || !session.doctorId || !caseId) return false;
  if (!(await canAccessCase(session.doctorId, caseId))) return false;
  await audit(session, 'READ', entity, entityId, { caseId });
  return true;
}

/** Medical reports: patient → own; doctor → with an active AccessGrant (audited); operator → own booth. */
async function reportDenied(fileUrl: string, session: Session): Promise<Response | null> {
  const report = await prisma.reportDoc.findFirst({
    where: { fileUrl },
    select: {
      id: true,
      patientId: true,
      session: { select: { boothId: true, case: { select: { id: true } } } },
    },
  });
  if (!report) return notFound();

  if (session.kind === 'patient') return report.patientId === session.patientId ? null : forbidden();

  if (session.role === 'DOCTOR' && session.doctorId) {
    // The report's own case, or (for reports uploaded outside a visit) any case of that patient.
    const caseIds = report.session?.case
      ? [report.session.case.id]
      : (await prisma.case.findMany({ where: { patientId: report.patientId }, select: { id: true } })).map((c) => c.id);
    for (const caseId of caseIds) {
      if (await doctorMay(session, caseId, 'ReportDoc', report.id)) return null;
    }
    return NextResponse.json({ error: 'ACCESS_EXPIRED' }, { status: 403 });
  }

  if (session.role === 'OPERATOR') {
    return session.boothId && report.session?.boothId === session.boothId ? null : forbidden();
  }
  return forbidden();
}

/** Booth recordings and replies (patient voice): linked to an Utterance → its booth session and case. */
async function visitAudioDenied(fileUrl: string, session: Session): Promise<Response | null> {
  const utt = await prisma.utterance.findFirst({
    where: { audioUrl: fileUrl },
    select: { id: true, session: { select: { boothId: true, patientId: true, case: { select: { id: true } } } } },
  });
  if (!utt) {
    // Generated booth prompts not stored as utterances (vitals, confirmation lines): booth operators only.
    return session.kind === 'staff' && session.role === 'OPERATOR' ? null : forbidden();
  }
  const bs = utt.session;
  if (session.kind === 'patient') return bs.patientId === session.patientId ? null : forbidden();
  if (session.role === 'OPERATOR') return session.boothId && session.boothId === bs.boothId ? null : forbidden();
  if (await doctorMay(session, bs.case?.id, 'Utterance', utt.id)) return null;
  return forbidden();
}

/** Dictation audio: the prescribing doctor, or a doctor with access to the case. */
async function dictationDenied(fileUrl: string, session: Session): Promise<Response | null> {
  const rx = await prisma.prescription.findFirst({
    where: { dictationAudioUrl: fileUrl },
    select: { id: true, doctorId: true, caseId: true },
  });
  if (!rx) return notFound();
  if (session.kind === 'staff' && session.role === 'DOCTOR' && session.doctorId === rx.doctorId) return null;
  if (await doctorMay(session, rx.caseId, 'Prescription', rx.id)) return null;
  return forbidden();
}

/**
 * Signature images: the same people who can open a printed prescription (proxy.ts /rx rule) —
 * booth operators (the print page loads it as an <img> at the booth) and doctors. Never patients,
 * government users or anonymous requests.
 */
async function signatureDenied(_fileUrl: string, session: Session): Promise<Response | null> {
  return session.kind === 'staff' && (session.role === 'OPERATOR' || session.role === 'DOCTOR') ? null : forbidden();
}

/** Voice-clone consent recordings: only the doctor who recorded it (linked via the consent audit row). */
async function voiceConsentDenied(fileUrl: string, session: Session): Promise<Response | null> {
  if (session.kind !== 'staff' || session.role !== 'DOCTOR') return forbidden();
  const row = await prisma.auditLog.findFirst({
    where: { action: 'doctor.voice_clone.consent', meta: { path: ['recordingUrl'], equals: fileUrl } },
    select: { actorId: true },
  });
  return row?.actorId === session.userId ? null : forbidden();
}

const TYPES: Record<string, string> = {
  wav: 'audio/wav', mp3: 'audio/mpeg', webm: 'audio/webm', ogg: 'audio/ogg', m4a: 'audio/mp4',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  pdf: 'application/pdf', json: 'application/json', txt: 'text/plain; charset=utf-8',
};

const RULES: Record<string, (fileUrl: string, s: Session) => Promise<Response | null>> = {
  audio: visitAudioDenied,
  utterances: visitAudioDenied,
  reports: reportDenied,
  dictations: dictationDenied,
  signatures: signatureDenied,
  'voice-consent': voiceConsentDenied,
};

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const parts = (await params).path;
  const rel = parts.join('/');
  if (!storedPath(rel)) return notFound();

  const folder = parts[0] ?? '';
  // Every login in this browser (booth staff and a doctor can be logged in side by side): the file
  // opens if any of them may see it.
  const sessions = await getSessions();
  const demoMode = process.env.DEMO_MODE !== 'false';

  if (folder === 'tts') {
    // Generated speech: the phone simulator plays it without a login (demo mode only).
    if (!sessions.length && !demoMode) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  } else {
    if (!sessions.length) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
    const rule = RULES[folder];
    if (rule) {
      let denied: Response | null = null;
      for (const session of sessions) {
        denied = await rule(`/api/files/${rel}`, session);
        if (!denied) break;
      }
      if (denied) return denied;
    }
  }

  let buf: Buffer;
  try {
    buf = await readStored(rel);
  } catch {
    return notFound();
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
