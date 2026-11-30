import { NextResponse } from 'next/server';
import { prisma, type Prisma } from '@nuskha/db';
import { guardDictatedDraft } from '@nuskha/domain';
import { romanizeDictation, structureDictation } from '@nuskha/agents';
import { providers } from '@nuskha/providers';
import type { LangCode } from '@nuskha/contracts';
import { withKeyHandling } from '@/lib/api';
import { audit } from '@/lib/audit';
import { saveFile } from '@/lib/storage';
import { requireDoctor } from '../../../_lib/doctor-auth';
import { isLang } from '../../../_lib/speech';
import { authorizeCaseForRx, metaJson, rxInclude, toRxView } from '../../../_lib/rx';

export const dynamic = 'force-dynamic';

const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
const EXT: Record<string, string> = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav' };

// POST /api/doctor/cases/[id]/dictation   multipart { audio, language? } | JSON { text }
// Dictation (mixed Hindi/English is fine) → STT → rx-structurer → guards (R1/R5) → DRAFT prescription.
// Needs speech (for audio) + OPENAI_API_KEY; without them → 503 KEY_NOT_SET and the editor offers manual entry.
export const POST = withKeyHandling(async (req: Request, ctx: RouteContext<'/api/doctor/cases/[id]/dictation'>) => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const denied = await authorizeCaseForRx(auth.doctorId, id);
  if (denied) return denied;

  const existing = await prisma.prescription.findUnique({ where: { caseId: id }, select: { id: true, status: true, doctorId: true } });
  if (existing?.status === 'SIGNED') return NextResponse.json({ error: 'ALREADY_SIGNED' }, { status: 409 });
  if (existing && existing.doctorId !== auth.doctorId) return NextResponse.json({ error: 'OWNED_BY_OTHER_DOCTOR' }, { status: 409 });

  // 1. Dictation text (typed, or transcribed from audio).
  let text = '';
  let audioUrl: string | null = null;
  const type = req.headers.get('content-type') ?? '';
  if (type.includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    const audio = form?.get('audio');
    if (!(audio instanceof Blob) || audio.size === 0) return NextResponse.json({ error: 'NO_AUDIO' }, { status: 400 });
    if (audio.size > MAX_AUDIO_BYTES) return NextResponse.json({ error: 'AUDIO_TOO_LARGE' }, { status: 400 });
    const doctor = await prisma.doctor.findUniqueOrThrow({ where: { id: auth.doctorId }, select: { languages: true } });
    const asked = form?.get('language');
    const language: LangCode = isLang(asked) ? asked : isLang(doctor.languages[0]) ? doctor.languages[0] : 'hi-IN';
    const buf = Buffer.from(await audio.arrayBuffer());
    const stt = await providers.stt().stt(buf, { language, mimeType: audio.type || 'audio/webm' });
    text = stt.text.trim();
    audioUrl = await saveFile(buf, EXT[(audio.type || 'audio/webm').split(';')[0]!] ?? 'webm', 'dictations');
  } else {
    const body = (await req.json().catch(() => null)) as { text?: unknown } | null;
    text = typeof body?.text === 'string' ? body.text.trim() : '';
  }
  if (!text) return NextResponse.json({ error: 'EMPTY_DICTATION' }, { status: 400 });
  if (text.length > 5000) return NextResponse.json({ error: 'DICTATION_TOO_LONG' }, { status: 400 });

  // 2. Structure (only what was said), then the R1/R5 guards against the transcript. A dictation in
  //    Hindi/Telugu script is also checked in English letters ("पैन 40" → "Pan 40"), made alongside.
  const [draft, latin] = await Promise.all([
    structureDictation(text),
    romanizeDictation(text).catch(() => null),
  ]);
  const guarded = guardDictatedDraft(draft, latin ? `${text}\n${latin}` : text);

  // 3. Save as the case's DRAFT (a new dictation replaces the previous draft rows).
  const rxId = await prisma.$transaction(async (tx) => {
    const data = {
      provisionalDiagnosis: draft.provisionalDiagnosis ?? null,
      adviceEn: draft.adviceEn ?? null,
      followUpDays: draft.followUpDays ?? null,
      dangerSigns: draft.dangerSigns as Prisma.InputJsonValue,
      dictationText: text,
      dictationAudioUrl: audioUrl,
    };
    const rx = existing
      ? await tx.prescription.update({ where: { id: existing.id }, data })
      : await tx.prescription.create({ data: { ...data, caseId: id, doctorId: auth.doctorId } });
    await tx.prescriptionItem.deleteMany({ where: { prescriptionId: rx.id } });
    const unclearItemIds: string[] = [];
    for (const it of guarded.items) {
      const row = await tx.prescriptionItem.create({
        data: {
          prescriptionId: rx.id,
          medicineGeneric: it.medicineGeneric,
          medicineBrand: it.medicineBrand ?? null,
          strength: it.strength ?? null,
          form: it.form ?? null,
          dose: it.dose,
          frequency: it.frequency,
          timing: it.timing,
          durationDays: it.durationDays,
          instructionsEn: it.instructionsEn ?? null,
          allowedAlternatives: it.allowedAlternatives,
          category: it.category,
          confirmedByDoctor: false,
        },
      });
      if (it.unclear) unclearItemIds.push(row.id);
    }
    await tx.prescription.update({
      where: { id: rx.id },
      data: { callScript: metaJson({ draft: { unclearItemIds, dropped: guarded.dropped, droppedAlternatives: guarded.droppedAlternatives } }) },
    });
    await tx.case.update({ where: { id }, data: { status: 'RX_DRAFTED' } });
    return rx.id;
  });

  await audit(auth.session, 'prescription.dictation', 'Prescription', rxId, {
    caseId: id,
    items: guarded.items.length,
    dropped: guarded.dropped.length,
    droppedAlternatives: guarded.droppedAlternatives.length,
    audio: !!audioUrl,
  });
  const rx = await prisma.prescription.findUniqueOrThrow({ where: { id: rxId }, include: rxInclude });
  return NextResponse.json({ prescription: toRxView(rx), transcript: text });
});
