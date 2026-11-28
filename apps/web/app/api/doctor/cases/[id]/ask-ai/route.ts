import { NextResponse } from 'next/server';
import { prisma, type Prisma } from '@nuskha/db';
import { canAccessCase } from '@nuskha/domain';
import { buildCaseSources, crossQuestion } from '@nuskha/agents';
import { withKeyHandling } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requireDoctor } from '../../../_lib/doctor-auth';
import { orNotice, readQuestion, translateText } from '../../../_lib/speech';
import { patientAtBooth, toQaItem } from '../../../_lib/qa';

export const dynamic = 'force-dynamic';

// POST /api/doctor/cases/[id]/ask-ai  { question, language } | multipart { audio, language }
// R8: answers come ONLY from this case's records, with citations that must resolve to real sources;
// otherwise "Not available". Never a diagnosis. Without OPENAI_API_KEY → 503 KEY_NOT_SET (Ask-patient still works).
export const POST = withKeyHandling(async (req: Request, ctx: RouteContext<'/api/doctor/cases/[id]/ask-ai'>) => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  if (!(await canAccessCase(auth.doctorId, id))) {
    return NextResponse.json({ error: 'ACCESS_EXPIRED', reason: 'ACCESS_EXPIRED' }, { status: 403 });
  }

  const q = await readQuestion(req);
  if (!q.ok) return NextResponse.json({ error: q.error }, { status: 400 });

  // 1. Question → English (the agent works in English).
  const questionEn = await translateText(q.text, q.language, 'en-IN');

  // 2. Only this case's data, as numbered sources.
  const c = await prisma.case.findUniqueOrThrow({
    where: { id },
    select: {
      patientId: true,
      session: {
        select: {
          utterances: { orderBy: { createdAt: 'asc' } },
          vitals: { orderBy: { capturedAt: 'desc' } },
        },
      },
    },
  });
  const [reports, history] = await Promise.all([
    prisma.reportDoc.findMany({ where: { patientId: c.patientId }, orderBy: { uploadedAt: 'desc' } }),
    prisma.medicalHistoryItem.findMany({ where: { patientId: c.patientId }, orderBy: { recordedAt: 'desc' } }),
  ]);
  const sources = buildCaseSources({ utterances: c.session.utterances, vitals: c.session.vitals, reports, history });

  // 3. Ask (post-validated inside crossQuestion).
  const result = await crossQuestion({ questionEn, sources });

  // 4. Answer back in the doctor's language (falls back to English if translation is unavailable).
  const back = result.available ? await orNotice(() => translateText(result.answer, 'en-IN', q.language)) : { value: result.answer };
  const answer = back.value ?? result.answer;

  const qa = await prisma.caseQA.create({
    data: {
      caseId: id,
      question: q.text,
      questionLang: q.language,
      questionEn,
      answeredBy: 'AI',
      answer,
      answerEn: result.answer,
      available: result.available,
      citations: result.citations as unknown as Prisma.InputJsonValue,
      answeredAt: new Date(),
    },
  });
  await audit(auth.session, 'case.ask_ai', 'CaseQA', qa.id, {
    caseId: id,
    available: result.available,
    citations: result.citations.length,
    spoken: q.spoken,
  });

  const booth = await patientAtBooth(id);
  return NextResponse.json({ item: toQaItem(qa, booth.present), notices: back.notice ? [back.notice] : [] });
});
