import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { ROOMS } from '@nuskha/contracts';
import {
  assignCase,
  buildCaseBundle,
  hasConsent,
  recordRadarEvent,
} from '@nuskha/domain';
import { withKeyHandling } from '@/lib/api';
import { emit } from '@/lib/realtime';
import { guard, transition } from '../_shared';

export const dynamic = 'force-dynamic';

/**
 * Submit the fully-confirmed case. R12 gates on DATA + SHARE_DOCTOR consent. Builds
 * the doctor-facing package (citations verified against the DB), stores doctor-only
 * considerations behind R3 label, records a de-identified radar event if RADAR consent
 * was given, then routes via Abhinav's assignCase.
 */
export const POST = withKeyHandling(
  async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const g = await guard(id);
    if ('response' in g) return g.response;
    if (!g.session.patientId) {
      return NextResponse.json({ error: 'PATIENT_NOT_LINKED' }, { status: 400 });
    }

    // R12: both mandatory consents required.
    const [dataOk, shareOk] = await Promise.all([
      hasConsent({ sessionId: id }, 'DATA'),
      hasConsent({ sessionId: id }, 'SHARE_DOCTOR'),
    ]);
    if (!dataOk || !shareOk) {
      return NextResponse.json(
        { error: 'CONSENT_MISSING', reasons: { DATA: dataOk, SHARE_DOCTOR: shareOk } },
        { status: 403 },
      );
    }

    const bundle = await buildCaseBundle(id);
    if (!bundle) {
      return NextResponse.json({ error: 'SESSION_INCOMPLETE' }, { status: 400 });
    }

    // First consult if the patient has no prior Case.
    const priorCases = await prisma.case.count({ where: { patientId: g.session.patientId } });
    const isFirstConsult = priorCases === 0;

    const created = await prisma.case.create({
      data: {
        sessionId: id,
        patientId: g.session.patientId,
        chiefComplaintEn: bundle.pkg.oneLine.slice(0, 500),
        chiefComplaintOriginal: bundle.pkg.oneLine.slice(0, 500),
        symptomJson: ((g.ctx.symptomJson ?? { symptoms: [], associated: [], negatives: [] }) as unknown) as object,
        package: bundle.pkg as unknown as object,
        considerations: bundle.considerations as unknown as object, // R3-safe: stored doctor-only; never returned to the booth response.
        specialtyRequired: bundle.specialty,
        urgency: bundle.urgency,
        isFirstConsult,
        status: 'SUBMITTED',
      },
      select: { id: true, urgency: true, specialtyRequired: true },
    });

    // Radar event (R13 anonymisation) — only if RADAR consent was granted.
    const radarOk = await hasConsent({ sessionId: id }, 'RADAR');
    if (radarOk) {
      try {
        const patient = await prisma.patient.findUnique({
          where: { id: g.session.patientId },
          select: { age: true, sex: true },
        });
        await recordRadarEvent({
          boothId: g.session.boothId,
          cluster: bundle.cluster,
          age: patient?.age,
          sex: patient?.sex ?? null,
        });
      } catch (e) {
        console.warn('[submit] radar record failed:', (e as Error).message);
      }
    }

    // Route and estimate wait time (Abhinav's A1).
    let etaMinutes = 15;
    try {
      const routed = await assignCase(created.id);
      etaMinutes = routed.etaMinutes;
    } catch (e) {
      console.warn('[submit] assignCase failed:', (e as Error).message);
    }

    const updated = await transition(id, g.session.state, 'WAITING_FOR_DOCTOR');
    await emit(ROOMS.booth(id), 'booth:wait_estimate', { minutes: etaMinutes });

    return NextResponse.json({
      ok: true,
      caseId: created.id,
      urgency: created.urgency,
      specialty: created.specialtyRequired,
      etaMinutes,
      state: updated.state,
    });
  },
);
