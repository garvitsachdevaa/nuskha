import { NextResponse, after } from 'next/server';
import { prisma, type Prisma } from '@nuskha/db';
import { checkItem, startRxExplainCall, translateTemplates, type ConsultMode } from '@nuskha/domain';
import { templateExplanation } from '@nuskha/agents';
import { ROOMS } from '@nuskha/contracts';
import { emit } from '@/lib/realtime';
import type { SignBlocker } from '@/components/doctor/types';
import { withKeyHandling } from '@/lib/api';
import { audit } from '@/lib/audit';
import { requireDoctor } from '../../../_lib/doctor-auth';
import { authorizeRx, currentHash, explainerInput, patientLang, readMeta, rxInclude, toRxView } from '../../../_lib/rx';
import { speakOrSilent } from '../../../_lib/speech';
import { doctorVoice } from '../../../_lib/voice-clone';
import { EN_LABEL_TEMPLATES, labelsFor } from '../../../../../rx/_lib/labels';

export const dynamic = 'force-dynamic';

// POST /api/doctor/prescriptions/[id]/sign
// R4 + R9 + R10: refuses (400 with reasons) unless every row is confirmed and clear, every row passes
// the prescribing rules for this consult mode, the doctor's registration/qualification/signature exist,
// and a preview exists for exactly this draft. Nothing reaches the patient before this succeeds.
export const POST = withKeyHandling(async (_req: Request, ctx: RouteContext<'/api/doctor/prescriptions/[id]/sign'>) => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const { id } = await ctx.params;
  const rx = await authorizeRx(auth.doctorId, id);
  if (rx instanceof Response) return rx;
  if (rx.status !== 'DRAFT') return NextResponse.json({ error: 'ALREADY_SIGNED' }, { status: 409 });

  const meta = readMeta(rx);
  const blockers: SignBlocker[] = [];
  if (rx.items.length === 0) blockers.push({ code: 'NO_ITEMS' });
  for (const i of rx.items) {
    if (!i.confirmedByDoctor) blockers.push({ code: 'ROW_NOT_CONFIRMED', itemId: i.id, detail: i.medicineGeneric });
    if (meta.draft.unclearItemIds.includes(i.id)) blockers.push({ code: 'ROW_UNCLEAR', itemId: i.id, detail: i.medicineGeneric });
    const check = checkItem(i.category, rx.case.consultMode as ConsultMode, rx.case.isFirstConsult);
    if (!check.ok) blockers.push({ code: check.reason, itemId: i.id, detail: i.medicineGeneric });
  }
  if (!rx.doctor.registrationNumber.trim()) blockers.push({ code: 'NO_REGISTRATION_NUMBER' });
  if (!rx.doctor.qualification.trim()) blockers.push({ code: 'NO_QUALIFICATION' });
  if (!rx.doctor.signatureUrl) blockers.push({ code: 'NO_SIGNATURE' });
  const preview = meta.preview;
  if (!preview) blockers.push({ code: 'NO_PREVIEW' });
  else if (preview.hash !== currentHash(rx)) blockers.push({ code: 'PREVIEW_STALE' });

  if (blockers.length || !preview) {
    await audit(auth.session, 'prescription.sign_refused', 'Prescription', rx.id, { blockers: blockers.map((b) => b.code) });
    return NextResponse.json({ error: 'CANNOT_SIGN', blockers }, { status: 400 });
  }

  const instructionsById = new Map(preview.items.map((i) => [i.id, i.instructionsPatient]));
  // Print labels for languages without reviewed labels (any of the 22): translated once now, saved with the
  // prescription so the print page needs no keys. English labels if translation is unavailable.
  const lang = patientLang(rx);
  const labels = !labelsFor(lang) && lang !== 'en-IN' ? await translateTemplates(EN_LABEL_TEMPLATES, lang, 'rx-labels') : null;
  const signedAt = new Date();
  const finalScript = {
    kind: 'RX_EXPLAIN_SOURCE',
    language: preview.language,
    translationAvailable: preview.translationAvailable,
    source: preview.source,
    segments: preview.callSegments,
    audioUrl: preview.audioUrl,
    previewHash: preview.hash,
    // The signature as it was when signed (a later re-drawn signature must not change this record).
    signatureUrl: rx.doctor.signatureUrl,
    labels: labels?.translated ? labels.templates : null,
  };

  const ok = await prisma.$transaction(async (tx) => {
    // Guard against a double sign racing this one.
    const res = await tx.prescription.updateMany({
      where: { id: rx.id, status: 'DRAFT' },
      data: {
        status: 'SIGNED',
        signedAt,
        advicePatient: preview.advicePatient || null,
        dangerSignsPatient: preview.dangerSignsPatient as Prisma.InputJsonValue,
        callScript: finalScript as unknown as Prisma.InputJsonValue,
      },
    });
    if (res.count !== 1) return false;
    for (const i of rx.items) {
      await tx.prescriptionItem.update({ where: { id: i.id }, data: { instructionsPatient: instructionsById.get(i.id) ?? null } });
    }
    await tx.case.update({ where: { id: rx.caseId }, data: { status: 'SIGNED' } });
    return true;
  });
  if (!ok) return NextResponse.json({ error: 'ALREADY_SIGNED' }, { status: 409 });

  await audit(auth.session, 'prescription.sign', 'Prescription', rx.id, {
    caseId: rx.caseId,
    items: rx.items.length,
    consultMode: rx.case.consultMode,
    previewHash: preview.hash,
  });
  // A5: the booth's waiting screen opens the print page (auto-prints). Only after signing (R4).
  await emit(ROOMS.booth(rx.case.sessionId), 'rx:ready', { prescriptionId: rx.id, printUrl: `/rx/${rx.id}/print?autoprint=1` });
  // A6: explanation call (needs a phone + CALLS consent). Runs after the response so signing stays fast.
  const segmentsEn = Object.fromEntries(templateExplanation(explainerInput(rx)).callSegments.map((s) => [s.id, s.text]));
  after(async () => {
    try {
      // R14: the doctor's cloned voice only with recorded consent + flag + key; otherwise the standard voice.
      const d = await prisma.doctor.findUnique({ where: { id: rx.doctorId }, select: { voiceCloneConsent: true, voiceId: true } });
      const voice = d ? doctorVoice(d) : undefined;
      const r = await startRxExplainCall(rx.id, (t, l) => speakOrSilent(t, l, voice), segmentsEn);
      await audit(auth.session, 'prescription.explain_call', 'Prescription', rx.id, { ...r, doctorVoice: !!voice });
    } catch (e) {
      console.error(`[rx] explanation call failed for ${rx.id}`, e);
    }
  });

  const fresh = await prisma.prescription.findUniqueOrThrow({ where: { id: rx.id }, include: rxInclude });
  return NextResponse.json({ prescription: toRxView(fresh) });
});
