import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { canAccessCase, startDoctorQuestionCall } from '@nuskha/domain';
import { ROOMS, type LangCode } from '@nuskha/contracts';
import { withKeyHandling } from '@/lib/api';
import { audit } from '@/lib/audit';
import { emit } from '@/lib/realtime';
import { requireDoctor } from '../../../_lib/doctor-auth';
import { cachedTts, orNotice, readQuestion, speakOrSilent, translateText, translateToPatient, type KeyNotice } from '../../../_lib/speech';
import { visitLanguage } from '../../../_lib/visit-language';
import { patientAtBooth, toQaItem } from '../../../_lib/qa';

export const dynamic = 'force-dynamic';

// POST /api/doctor/cases/[id]/ask-patient  { question, language } | multipart { audio, language }
// Sends the doctor's question to the patient waiting at the booth (doctor:question). Dev's booth plays it,
// records the answer, updates the CaseQA and emits patient:answer to the doctor's room.
// Missing translation/TTS keys never block the doctor: the question goes as text only.
export const POST = withKeyHandling(async (req: Request, ctx: RouteContext<'/api/doctor/cases/[id]/ask-patient'>) => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  if (!(await canAccessCase(auth.doctorId, id))) {
    return NextResponse.json({ error: 'ACCESS_EXPIRED', reason: 'ACCESS_EXPIRED' }, { status: 403 });
  }

  const q = await readQuestion(req);
  if (!q.ok) return NextResponse.json({ error: q.error }, { status: 400 });

  const c = await prisma.case.findUniqueOrThrow({
    where: { id },
    select: { session: { select: { language: true } }, patient: { select: { preferredLanguage: true, sex: true, age: true } } },
  });
  // The language the patient chose at the booth for this visit (they may be standing there now),
  // else their saved preference.
  const patientLang: LangCode = visitLanguage(c.session?.language, c.patient.preferredLanguage);
  const notices: KeyNotice[] = [];

  // 1. English copy for the record (best effort).
  const en = await orNotice(() => translateText(q.text, q.language, 'en-IN'));
  if (en.notice) notices.push(en.notice);

  // 2. Patient-language text, then speech. Either missing → text only (the operator reads it out).
  let text = q.text;
  let audioUrl = '';
  // Said to the patient on a call: respectful, in their gender, meaning kept.
  const addressee = { sex: c.patient.sex as 'MALE' | 'FEMALE' | 'OTHER', age: c.patient.age };
  const toPatient = await orNotice(() => translateToPatient(q.text, q.language, patientLang, { kind: 'reply', addressee }));
  if (toPatient.notice) {
    notices.push({ ...toPatient.notice, feature: "Spoken questions in the patient's language" });
  } else {
    text = toPatient.value;
    const spoken = await orNotice(() => cachedTts(text, patientLang));
    if (spoken.notice) notices.push({ ...spoken.notice, feature: 'Spoken questions' });
    else audioUrl = spoken.value;
  }

  const qa = await prisma.caseQA.create({
    data: { caseId: id, question: q.text, questionLang: q.language, questionEn: en.value ?? null },
  });

  // 3. Deliver live if the patient is still at the booth; otherwise a DOCTOR_QUESTION phone call (A6).
  const booth = await patientAtBooth(id);
  let delivery: 'BOOTH' | 'PHONE_CALL' | 'NO_PHONE' | 'NO_CONSENT' = 'BOOTH';
  if (booth.present) await emit(ROOMS.booth(booth.sessionId), 'doctor:question', { qaId: qa.id, text, audioUrl });
  else {
    const call = await startDoctorQuestionCall(
      qa.id,
      { text, language: toPatient.notice ? q.language : patientLang, textEn: en.value ?? undefined },
      speakOrSilent,
    );
    delivery = 'callId' in call ? 'PHONE_CALL' : call.skipped === 'NO_CONSENT' ? 'NO_CONSENT' : 'NO_PHONE';
  }

  await audit(auth.session, 'case.ask_patient', 'CaseQA', qa.id, {
    caseId: id,
    delivery,
    textOnly: !audioUrl,
    spoken: q.spoken,
  });

  return NextResponse.json({
    item: toQaItem(qa, booth.present),
    delivery,
    patientText: text,
    audioUrl: audioUrl || null,
    notices,
  });
});
