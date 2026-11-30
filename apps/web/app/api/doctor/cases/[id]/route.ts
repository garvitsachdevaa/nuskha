import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { CasePackageSchema, DoctorOnlyConsiderationsSchema } from '@nuskha/contracts';
import { withKeyHandling } from '@/lib/api';
import type { CaseView } from '@/components/doctor/types';
import { activeGrant, readContext } from '@nuskha/domain';
import { audit } from '@/lib/audit';
import { requireDoctor } from '../../_lib/doctor-auth';

export const dynamic = 'force-dynamic';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

// GET /api/doctor/cases/[id]: everything the case view needs, incl. citation sources.
export const GET = withKeyHandling(async (_req: Request, ctx: RouteContext<'/api/doctor/cases/[id]'>) => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const { doctorId } = auth;
  const { id } = await ctx.params;

  const exists = await prisma.case.findUnique({ where: { id }, select: { id: true } });
  if (!exists) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });

  // 1. Time-bound access (R11, G6). A doctor who held a grant before → ACCESS_EXPIRED (UI offers
  //    "Request access"); a doctor who never had one → NO_ACCESS.
  const grant = await activeGrant(doctorId, id);
  if (!grant) {
    const hadGrant = await prisma.accessGrant.findFirst({ where: { caseId: id, doctorId }, select: { id: true } });
    const reason = hadGrant ? 'ACCESS_EXPIRED' : 'NO_ACCESS';
    await audit(auth.session, 'case.read_denied', 'Case', id, { reason });
    return NextResponse.json({ error: reason, reason }, { status: 403 });
  }

  // 2. Audit every read.
  await audit(auth.session, 'case.read', 'Case', id);

  // 3. First open by the assigned doctor stops the SLA clock.
  const c0 = await prisma.case.findUniqueOrThrow({ where: { id } });
  if (c0.assignedDoctorId === doctorId && (!c0.openedAt || c0.status === 'ASSIGNED')) {
    await prisma.case.update({
      where: { id },
      data: {
        ...(c0.openedAt ? {} : { openedAt: new Date() }),
        ...(c0.status === 'ASSIGNED' ? { status: 'IN_REVIEW' } : {}),
      },
    });
  }

  // 4. Load the view.
  const c = await prisma.case.findUniqueOrThrow({
    where: { id },
    include: {
      patient: { include: { history: { orderBy: { recordedAt: 'desc' } } } },
      session: {
        include: {
          booth: { select: { name: true, district: true } },
          vitals: { orderBy: { capturedAt: 'desc' } },
          utterances: { orderBy: { createdAt: 'asc' } },
        },
      },
    },
  });
  const reports = (
    await prisma.reportDoc.findMany({
      where: { patientId: c.patientId },
      orderBy: [{ reportDate: 'desc' }, { uploadedAt: 'desc' }],
    })
  ).sort((a, b) => Number(b.sessionId === c.sessionId) - Number(a.sessionId === c.sessionId)); // this visit first

  const pkg = c.package == null ? null : CasePackageSchema.safeParse(c.package);
  if (pkg && !pkg.success) console.warn(`[doctor] case ${id}: package failed validation`);
  const cons = c.considerations == null ? null : DoctorOnlyConsiderationsSchema.safeParse(c.considerations);
  if (cons && !cons.success) console.warn(`[doctor] case ${id}: considerations failed validation`);

  // The points the patient confirmed at the booth (structured intake): made once, shown first.
  const intake = readContext(c.session.context).intake;
  const patientPoints: CaseView['patientPoints'] = intake?.points?.length
    ? {
        points: intake.points,
        confirmed: !!intake.confirmed,
        disputed: !!intake.disputed,
        storyUtteranceId: intake.storyUtteranceId ?? null,
      }
    : null;

  const view: CaseView = {
    id: c.id,
    viewerDoctorId: doctorId,
    status: c.status,
    urgency: c.urgency,
    consultMode: c.consultMode,
    isFirstConsult: c.isFirstConsult,
    specialtyRequired: c.specialtyRequired,
    chiefComplaintEn: c.chiefComplaintEn,
    chiefComplaintOriginal: c.chiefComplaintOriginal,
    createdAt: c.createdAt.toISOString(),
    slaDueAt: iso(c.slaDueAt),
    openedAt: iso(c.openedAt),
    accessExpiresAt: grant.expiresAt.toISOString(),
    patient: {
      id: c.patient.id,
      name: c.patient.name,
      age: c.patient.age,
      sex: c.patient.sex,
      language: c.session.language ?? c.patient.preferredLanguage, // this visit's language
      village: c.patient.village,
      district: c.patient.district,
    },
    booth: { name: c.session.booth.name, district: c.session.booth.district },
    patientPoints,
    package: pkg?.success ? pkg.data : null,
    considerations: cons?.success ? cons.data : null,
    vitals: c.session.vitals.map((v) => ({
      id: v.id,
      bpSys: v.bpSys,
      bpDia: v.bpDia,
      pulse: v.pulse,
      spo2: v.spo2,
      tempC: v.tempC,
      weightKg: v.weightKg,
      source: v.source,
      capturedAt: v.capturedAt.toISOString(),
    })),
    reports: reports.map((r) => ({
      id: r.id,
      fileUrl: r.fileUrl,
      docType: r.docType,
      reportDate: iso(r.reportDate),
      uploadedAt: r.uploadedAt.toISOString(),
      aiSummary: r.aiSummary,
      fromThisVisit: r.sessionId === c.sessionId,
    })),
    history: c.patient.history.map((h) => ({
      id: h.id,
      type: h.type,
      value: h.value,
      status: h.status,
      source: h.source,
      sourceRef: h.sourceRef,
      confirmedByPatient: h.confirmedByPatient,
      recordedAt: h.recordedAt.toISOString(),
    })),
    utterances: c.session.utterances.map((u) => ({
      id: u.id,
      speaker: u.speaker,
      language: u.language,
      textOriginal: u.textOriginal,
      textEn: u.textEn,
      audioUrl: u.audioUrl,
      createdAt: u.createdAt.toISOString(),
    })),
  };

  return NextResponse.json(view);
});
