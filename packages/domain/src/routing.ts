// Routing + SLA (Abhinav, A1). Signature of assignCase() is stable: Dev calls it on case
// submit and on emergency. Needs no API keys; works in a zero-key setup.
import { prisma } from '@nuskha/db';
import { emitRealtime } from '@nuskha/providers';
import { ROOMS, type SocketEventName, type SocketEvents } from '@nuskha/contracts';
import { grantAccess } from './access';
import { auditLog } from './audit';

export const ACTIVE_STATUSES = ['ASSIGNED', 'IN_REVIEW', 'LIVE_CONSULT', 'RX_DRAFTED'] as const;
export const GP_SPECIALTY = 'General Medicine';
export const EMERGENCY_SLA_MINUTES = 2;

const slaMinutes = () => Number(process.env.SLA_MINUTES) || 15;

/** Typed wrapper around POST /internal/emit. Never throws (a missing worker must not break routing). */
function emitServer<E extends SocketEventName>(room: string, event: E, payload: SocketEvents[E]) {
  return emitRealtime(room, event, payload);
}

// ---------------------------------------------------------------------------
// Pure selection (unit-testable without a DB)
// ---------------------------------------------------------------------------
export type DoctorCandidate = {
  id: string;
  specialties: string[];
  languages: string[];
  onCall: boolean;
  maxQueue: number;
  activeCount: number;
};

export function pickDoctor(
  c: { urgency: 'EMERGENCY' | 'PRIORITY' | 'ROUTINE'; specialtyRequired: string; patientLanguage: string },
  doctors: DoctorCandidate[],
): DoctorCandidate | undefined {
  const byQueue = (a: DoctorCandidate, b: DoctorCandidate) => a.activeCount - b.activeCount;

  if (c.urgency === 'EMERGENCY') {
    // R2: never wait in the routine queue. Prefer on-call, then any verified doctor (shortest queue).
    return doctors.find((d) => d.onCall) ?? [...doctors].sort(byQueue)[0];
  }

  const speaks = (d: DoctorCandidate) => Number(d.languages.includes(c.patientLanguage));
  const best = (list: DoctorCandidate[]) => [...list].sort((a, b) => speaks(b) - speaks(a) || byQueue(a, b))[0];
  const hasRoom = (d: DoctorCandidate) => d.activeCount < d.maxQueue;
  const knows = (spec: string) => (d: DoctorCandidate) => d.specialties.includes(spec);
  const right = (d: DoctorCandidate) => knows(c.specialtyRequired)(d) || knows(GP_SPECIALTY)(d);

  // A case must reach a doctor whenever one is available; waiting unassigned means no doctor sees it.
  return (
    best(doctors.filter((d) => knows(c.specialtyRequired)(d) && hasRoom(d))) ?? // 1. the right specialist with room
    best(doctors.filter((d) => knows(GP_SPECIALTY)(d) && hasRoom(d))) ?? //        2. a general physician with room
    best(doctors.filter(right)) ?? //                                               3. the right kind of doctor, over the limit
    best(doctors.filter(hasRoom)) ?? //                                             4. no such doctor available: anyone with room
    best(doctors) //                                                                5. … or anyone available
  );
}

// ---------------------------------------------------------------------------
// assignCase
// ---------------------------------------------------------------------------
export async function assignCase(
  caseId: string,
  opts: { excludeDoctorId?: string } = {},
): Promise<{ doctorId: string | null; etaMinutes: number }> {
  const c = await prisma.case.findUniqueOrThrow({ where: { id: caseId }, include: { patient: true } });
  const emergency = c.urgency === 'EMERGENCY';

  const doctors = await prisma.doctor.findMany({
    where: {
      verified: true,
      ...(emergency ? {} : { available: true }),
      ...(opts.excludeDoctorId ? { id: { not: opts.excludeDoctorId } } : {}),
    },
    include: { cases: { where: { status: { in: [...ACTIVE_STATUSES] } }, select: { id: true } } },
  });

  const pick = pickDoctor(
    { urgency: c.urgency, specialtyRequired: c.specialtyRequired, patientLanguage: c.patient.preferredLanguage },
    doctors.map((d) => ({
      id: d.id,
      specialties: d.specialties,
      languages: d.languages,
      onCall: d.onCall,
      maxQueue: d.maxQueue,
      activeCount: d.cases.length,
    })),
  );

  if (!pick) {
    // Nobody can take it right now: the SLA job retries ROUTED cases every minute.
    await prisma.case.update({
      where: { id: caseId },
      data: { status: 'ROUTED', assignedDoctorId: null, slaDueAt: null },
    });
    return { doctorId: null, etaMinutes: 30 };
  }

  const now = new Date();
  const sla = emergency ? EMERGENCY_SLA_MINUTES : slaMinutes();
  await prisma.case.update({
    where: { id: caseId },
    data: {
      assignedDoctorId: pick.id,
      status: 'ASSIGNED',
      assignedAt: now,
      openedAt: null,
      slaDueAt: new Date(now.getTime() + sla * 60_000),
      specialtyRequired: pick.specialties.includes(c.specialtyRequired) ? c.specialtyRequired : GP_SPECIALTY,
    },
  });
  await grantAccess(caseId, pick.id, 'assignment'); // R11: time-bound access (G6)
  await emitServer(ROOMS.doctor(pick.id), 'case:new', { caseId, urgency: c.urgency });

  const etaMinutes = emergency ? EMERGENCY_SLA_MINUTES : Math.min(slaMinutes(), (pick.activeCount + 1) * 4);
  return { doctorId: pick.id, etaMinutes };
}

// ---------------------------------------------------------------------------
// SLA sweep (run every minute by apps/worker/src/jobs/sla.ts)
// ---------------------------------------------------------------------------
// Cases already nudged by this worker process (avoids a nudge every minute; a restart re-nudges once).
const nudged = new Set<string>();

export type SlaSweepResult = { nudged: string[]; reassigned: string[]; retried: string[] };

export async function slaSweep(now: Date = new Date()): Promise<SlaSweepResult> {
  const result: SlaSweepResult = { nudged: [], reassigned: [], retried: [] };

  // 1 + 2: assigned but not yet opened by the doctor.
  const waiting = await prisma.case.findMany({ where: { status: 'ASSIGNED', openedAt: null } });
  for (const c of waiting) {
    if (!c.slaDueAt || !c.assignedAt || !c.assignedDoctorId) continue;
    const due = c.slaDueAt.getTime();
    const start = c.assignedAt.getTime();

    if (now.getTime() >= due) {
      // Breach → REASSIGNED + audit, then route again excluding the doctor who missed it.
      try {
        const fromDoctorId = c.assignedDoctorId;
        await prisma.case.update({ where: { id: c.id }, data: { status: 'REASSIGNED' } });
        await auditLog({ actorType: 'SYSTEM', actorId: 'sla-job' }, 'case.sla_reassign', 'Case', c.id, {
          fromDoctorId,
          slaDueAt: c.slaDueAt.toISOString(),
          urgency: c.urgency,
        });
        nudged.delete(c.id);
        await assignCase(c.id, { excludeDoctorId: fromDoctorId });
        result.reassigned.push(c.id);

        if (c.urgency === 'EMERGENCY') {
          // Emergency not opened within 2 minutes: alert every on-call doctor as well.
          const onCall = await prisma.doctor.findMany({ where: { verified: true, onCall: true } });
          await Promise.all(
            onCall.map((d) => emitServer(ROOMS.doctor(d.id), 'case:new', { caseId: c.id, urgency: 'EMERGENCY' })),
          );
        }
      } catch (e) {
        console.error(`[sla] reassign failed for case ${c.id}`, e);
      }
      continue;
    }

    // Past 50% of the SLA window → nudge the doctor once.
    if (now.getTime() >= start + (due - start) / 2 && !nudged.has(c.id)) {
      nudged.add(c.id);
      const minutesLeft = Math.max(0, Math.ceil((due - now.getTime()) / 60_000));
      await emitServer(ROOMS.doctor(c.assignedDoctorId), 'case:sla_nudge', { caseId: c.id, minutesLeft });
      result.nudged.push(c.id);
    }
  }

  // 3: unassigned cases → try again.
  const routed = await prisma.case.findMany({ where: { status: 'ROUTED' } });
  for (const c of routed) {
    try {
      const r = await assignCase(c.id);
      if (r.doctorId) result.retried.push(c.id);
    } catch (e) {
      console.error(`[sla] retry failed for case ${c.id}`, e);
    }
  }

  return result;
}

/** Test helper: forget which cases were nudged. */
export function _resetSlaState() {
  nudged.clear();
}
