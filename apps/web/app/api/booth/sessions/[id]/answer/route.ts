import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { ROOMS, type LangCode } from '@nuskha/contracts';
import { providers } from '@nuskha/providers';
import { withKeyHandling } from '@/lib/api';
import { emit } from '@/lib/realtime';
import { saveFile } from '@/lib/storage';
import { guard } from '../_shared';

export const dynamic = 'force-dynamic';

/**
 * Patient's answer to a live doctor question. Multipart form:
 *   qaId: string
 *   audio: Blob
 * Server transcribes → translates → updates CaseQA → emits patient:answer to the doctor room.
 */
export const POST = withKeyHandling(
  async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;
    const form = await req.formData();
    const qaId = String(form.get('qaId') ?? '');
    const audio = form.get('audio');
    if (!qaId || !(audio instanceof File)) {
      return NextResponse.json({ error: 'qaId + audio required' }, { status: 400 });
    }

    const qa = await prisma.caseQA.findUnique({
      where: { id: qaId },
      select: { id: true, caseId: true, case: { select: { assignedDoctorId: true } } },
    });
    if (!qa) return NextResponse.json({ error: 'QA_NOT_FOUND' }, { status: 404 });

    const lang = (g.session.language ?? 'en-IN') as LangCode;
    const buf = Buffer.from(await audio.arrayBuffer());
    const audioUrl = await saveFile(buf, 'webm', 'audio');

    const stt = await providers.stt().stt(buf, {
      mimeType: audio.type || 'audio/webm',
      language: lang,
    });
    const answerEn =
      lang === 'en-IN'
        ? stt.text
        : await providers.translate().translate(stt.text, { from: lang, to: 'en-IN' });

    await prisma.caseQA.update({
      where: { id: qaId },
      data: {
        answer: stt.text,
        answerEn,
        answeredBy: 'PATIENT',
        answeredAt: new Date(),
      },
    });

    // Also save as an Utterance so the doctor view's citation chips can resolve to it.
    await prisma.utterance.create({
      data: {
        sessionId: id,
        speaker: 'PATIENT',
        language: lang,
        textOriginal: stt.text,
        textEn: answerEn,
        audioUrl,
        sttConfidence: stt.confidence,
      },
    });

    if (qa.case.assignedDoctorId) {
      await emit(ROOMS.doctor(qa.case.assignedDoctorId), 'patient:answer', {
        qaId,
        answer: stt.text,
        answerEn,
      });
    }

    return NextResponse.json({ ok: true, qaId, transcript: stt.text, answerEn });
  },
);
