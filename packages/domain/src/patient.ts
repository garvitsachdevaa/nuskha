// Patient app (PWA) data. OWNER: Garvit.
// R3: never select Case.considerations / Case.package / provisionalDiagnosis for patients.
// R4: only SIGNED prescriptions (and their reminders) ever reach the patient.
import { prisma, type AppointmentMode } from '@nuskha/db';
import { SPECIALTIES } from '@nuskha/contracts';
import { auditLog } from './audit';
import { DAY, MINUTE, hhmmToMinutes, isHHMM, istAt, istHHMM, startOfTodayIST } from './time';

const patientActor = (patientId: string) => ({ actorType: 'PATIENT', actorId: patientId });

export async function patientProfile(patientId: string) {
  return prisma.patient.findUnique({
    where: { id: patientId },
    select: { id: true, name: true, preferredLanguage: true },
  });
}

// ---------------------------------------------------------------- Today

export type TodayItem = { id: string; time: string; dueAt: Date; medicines: string; status: string };

/** Medicines due today (IST), from active, signed plans. */
export async function patientToday(patientId: string, now: Date = new Date()): Promise<TodayItem[]> {
  const start = startOfTodayIST(now);
  const reminders = await prisma.reminder.findMany({
    where: {
      dueAt: { gte: start, lt: new Date(start.getTime() + DAY) },
      plan: { patientId, active: true, prescription: { status: 'SIGNED' } },
    },
    orderBy: { dueAt: 'asc' },
    select: { id: true, dueAt: true, medicineName: true, status: true },
  });
  return reminders.map((r) => ({ id: r.id, time: istHHMM(r.dueAt), dueAt: r.dueAt, medicines: r.medicineName, status: r.status }));
}

/** Patient taps "I took it". Only their own reminder, only for today. */
export async function markReminderTaken(patientId: string, reminderId: string, now: Date = new Date()): Promise<boolean> {
  const start = startOfTodayIST(now);
  const r = await prisma.reminder.findFirst({
    where: { id: reminderId, plan: { patientId, prescription: { status: 'SIGNED' } } },
    select: { id: true, dueAt: true, status: true },
  });
  if (!r || r.dueAt < start || r.dueAt >= new Date(start.getTime() + DAY)) return false;
  if (r.status !== 'TAKEN') {
    await prisma.reminder.update({ where: { id: r.id }, data: { status: 'TAKEN' } });
    await auditLog(patientActor(patientId), 'REMINDER_TAKEN', 'Reminder', r.id, { via: 'app' });
  }
  return true;
}

// ---------------------------------------------------------------- History

export async function patientHistory(patientId: string) {
  const [cases, reports] = await Promise.all([
    prisma.case.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        createdAt: true,
        chiefComplaintOriginal: true,
        status: true,
        assignedDoctor: { select: { name: true, qualification: true } },
        session: { select: { booth: { select: { name: true } } } },
        prescription: {
          select: {
            id: true,
            status: true,
            signedAt: true,
            qrToken: true,
            advicePatient: true,
            adviceEn: true,
            followUpDays: true,
            dangerSigns: true,
            dangerSignsPatient: true,
            doctor: { select: { name: true, qualification: true, registrationNumber: true } },
            items: {
              select: {
                id: true, medicineGeneric: true, medicineBrand: true, strength: true, form: true, dose: true,
                frequency: true, timing: true, durationDays: true, instructionsPatient: true, instructionsEn: true,
                allowedAlternatives: true,
              },
            },
          },
        },
      },
    }),
    prisma.reportDoc.findMany({
      where: { patientId },
      orderBy: { uploadedAt: 'desc' },
      select: { id: true, uploadedAt: true, reportDate: true, docType: true, fileUrl: true },
    }),
  ]);

  const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

  return {
    visits: cases.map((c) => {
      const rx = c.prescription?.status === 'SIGNED' ? c.prescription : null; // R4
      return {
        id: c.id,
        date: c.createdAt,
        complaint: c.chiefComplaintOriginal,
        booth: c.session.booth.name,
        doctor: rx?.doctor ?? c.assignedDoctor,
        prescription: rx && {
          id: rx.id,
          signedAt: rx.signedAt,
          qrToken: rx.qrToken, // patient's own verify code (shown to the pharmacist)
          qualification: rx.doctor.qualification,
          advice: rx.advicePatient ?? rx.adviceEn,
          followUpDays: rx.followUpDays,
          dangerSigns: strings(rx.dangerSignsPatient).length ? strings(rx.dangerSignsPatient) : strings(rx.dangerSigns),
          registrationNumber: rx.doctor.registrationNumber,
          items: rx.items.map(({ instructionsPatient, instructionsEn, ...i }) => ({
            ...i,
            instructions: instructionsPatient ?? instructionsEn,
          })),
        },
      };
    }),
    reports: reports.map((r) => ({ id: r.id, date: r.reportDate ?? r.uploadedAt, docType: r.docType, fileUrl: r.fileUrl })),
  };
}

// ---------------------------------------------------------------- Reminders

export async function patientReminderPlans(patientId: string, now: Date = new Date()) {
  const plans = await prisma.followUpPlan.findMany({
    where: { patientId, optedIn: true, prescription: { status: 'SIGNED' } },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      active: true,
      createdAt: true,
      prescription: { select: { signedAt: true, doctor: { select: { name: true } } } },
      reminders: {
        where: { status: 'PENDING', dueAt: { gt: now } },
        orderBy: { dueAt: 'asc' },
        select: { dueAt: true, medicineName: true },
      },
    },
  });
  return plans.map((p) => {
    const slots = new Map<string, { time: string; medicines: string; upcoming: number; until: Date }>();
    for (const r of p.reminders) {
      const time = istHHMM(r.dueAt);
      const s = slots.get(time) ?? { time, medicines: r.medicineName, upcoming: 0, until: r.dueAt };
      s.upcoming += 1;
      s.until = r.dueAt;
      slots.set(time, s);
    }
    return {
      id: p.id,
      active: p.active,
      startedAt: p.createdAt,
      doctorName: p.prescription.doctor.name,
      slots: [...slots.values()].sort((a, b) => hhmmToMinutes(a.time) - hhmmToMinutes(b.time)),
    };
  });
}

/** "Stop calls" / start again. Takes effect immediately (the reminder job checks plan.active). */
export async function setPlanActive(patientId: string, planId: string, active: boolean): Promise<boolean> {
  const plan = await prisma.followUpPlan.findFirst({ where: { id: planId, patientId }, select: { id: true, active: true } });
  if (!plan) return false;
  if (plan.active !== active) {
    await prisma.followUpPlan.update({ where: { id: planId }, data: { active } });
    await auditLog(patientActor(patientId), active ? 'REMINDERS_RESUMED' : 'REMINDERS_STOPPED', 'FollowUpPlan', planId, { via: 'app' });
  }
  return true;
}

/** Move every upcoming reminder at `from` (IST "HH:MM") to `to`, keeping its day. Returns how many moved. */
export async function moveReminderSlot(
  patientId: string,
  planId: string,
  from: string,
  to: string,
  now: Date = new Date(),
): Promise<number | null> {
  if (!isHHMM(from) || !isHHMM(to)) return null;
  const plan = await prisma.followUpPlan.findFirst({ where: { id: planId, patientId }, select: { id: true } });
  if (!plan) return null;
  const reminders = await prisma.reminder.findMany({
    where: { planId, status: 'PENDING', dueAt: { gt: now } },
    select: { id: true, dueAt: true },
  });
  const shift = (hhmmToMinutes(to) - hhmmToMinutes(from)) * MINUTE;
  const moving = reminders.filter((r) => istHHMM(r.dueAt) === from);
  if (shift !== 0) {
    await prisma.$transaction(
      moving.map((r) => prisma.reminder.update({ where: { id: r.id }, data: { dueAt: new Date(r.dueAt.getTime() + shift) } })),
    );
    await auditLog(patientActor(patientId), 'REMINDER_TIME_CHANGED', 'FollowUpPlan', planId, { from, to, count: moving.length });
  }
  return moving.length;
}

// ---------------------------------------------------------------- Booking

export const BOOKING_TIMES = ['10:00', '12:00', '16:00'] as const;
export const NOT_SURE = 'Not sure';

/** Next 3 days' slots (simple fixed times; no real scheduling logic for the demo). */
export function bookingSlots(now: Date = new Date()): Date[] {
  const today = startOfTodayIST(now);
  const slots: Date[] = [];
  for (let d = 0; d <= 3 && slots.length < 9; d++) {
    for (const t of BOOKING_TIMES) {
      const at = istAt(new Date(today.getTime() + d * DAY), t);
      if (at.getTime() > now.getTime() + 60 * MINUTE) slots.push(at);
    }
  }
  return slots.slice(0, 9);
}

export async function createAppointment(
  patientId: string,
  input: { specialty: string; mode: AppointmentMode; slotStart: Date },
  now: Date = new Date(),
) {
  const specialtyOk = input.specialty === NOT_SURE || (SPECIALTIES as readonly string[]).includes(input.specialty);
  const slotOk = bookingSlots(now).some((s) => s.getTime() === input.slotStart.getTime());
  if (!specialtyOk || !slotOk) return null;

  // Booth visits go to the booth the patient used last (or none if they never visited one).
  const lastSession =
    input.mode === 'BOOTH'
      ? await prisma.boothSession.findFirst({ where: { patientId }, orderBy: { startedAt: 'desc' }, select: { boothId: true } })
      : null;
  const appt = await prisma.appointment.create({
    data: {
      patientId,
      specialty: input.specialty,
      mode: input.mode,
      slotStart: input.slotStart,
      boothId: lastSession?.boothId ?? null,
    },
    select: { id: true, specialty: true, mode: true, slotStart: true, status: true, booth: { select: { name: true } } },
  });
  await auditLog(patientActor(patientId), 'APPOINTMENT_BOOKED', 'Appointment', appt.id, { mode: input.mode });
  return appt;
}

export async function upcomingAppointments(patientId: string, now: Date = new Date()) {
  return prisma.appointment.findMany({
    where: { patientId, slotStart: { gte: now }, status: 'BOOKED' },
    orderBy: { slotStart: 'asc' },
    select: { id: true, specialty: true, mode: true, slotStart: true, status: true, booth: { select: { name: true } } },
  });
}
