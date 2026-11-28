import { CitationSchema } from '@nuskha/contracts';
import { prisma, type CaseQA } from '@nuskha/db';
import { z } from 'zod';
import type { QaItem } from '@/components/doctor/types';

const Citations = z.array(CitationSchema);

/** Is the patient still at the booth and able to answer live (A3)? */
export async function patientAtBooth(caseId: string): Promise<{ present: boolean; sessionId: string }> {
  const c = await prisma.case.findUniqueOrThrow({
    where: { id: caseId },
    select: { status: true, sessionId: true, session: { select: { state: true } } },
  });
  return { present: c.session.state === 'WAITING_FOR_DOCTOR' && c.status !== 'PATIENT_LEFT', sessionId: c.sessionId };
}

export function toQaItem(qa: CaseQA, patientPresent: boolean): QaItem {
  const isAi = qa.answeredBy === 'AI';
  const parsed = Citations.safeParse(qa.citations ?? []);
  const answered = qa.answer != null || qa.answerEn != null;
  return {
    id: qa.id,
    kind: isAi ? 'AI' : 'PATIENT',
    question: qa.question,
    questionLang: qa.questionLang,
    questionEn: qa.questionEn,
    answer: qa.answer,
    answerEn: qa.answerEn,
    available: isAi ? (qa.available ?? false) : null,
    citations: parsed.success ? parsed.data : [],
    status: answered ? 'answered' : patientPresent ? 'sent' : 'patient_left',
    createdAt: qa.createdAt.toISOString(),
    answeredAt: qa.answeredAt?.toISOString() ?? null,
  };
}
