// G9 tests: patient app data. R3 (nothing doctor-only), R4 (only signed prescriptions), ownership.
// Skipped automatically when Postgres is unreachable.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nuskha/db';
import {
  bookingSlots,
  createAppointment,
  markReminderTaken,
  moveReminderSlot,
  patientHistory,
  patientReminderPlans,
  patientToday,
  setPlanActive,
} from './patient';
import { istAt, istHHMM, startOfTodayIST, DAY } from './time';

describe('time helpers', () => {
  it('IST clock times', () => {
    expect(istHHMM(new Date('2026-11-29T02:30:00Z'))).toBe('08:00');
    const today = startOfTodayIST(new Date('2026-11-29T05:00:00Z'));
    expect(istAt(today, '20:00').toISOString()).toBe('2026-11-29T14:30:00.000Z');
  });
  it('booking slots are in the future and at fixed times', () => {
    const now = new Date('2026-11-29T05:00:00Z'); // 10:30 IST
    const slots = bookingSlots(now);
    expect(slots.length).toBe(9);
    expect(slots.every((s) => s.getTime() > now.getTime())).toBe(true);
    expect(new Set(slots.map(istHHMM))).toEqual(new Set(['10:00', '12:00', '16:00']));
    expect(istHHMM(slots[0]!)).toBe('12:00'); // 10:00 today has passed; 12:00 is 90 min away (≥ 60 min notice)
    expect(bookingSlots(new Date('2026-11-29T05:45:00Z')).map(istHHMM)[0]).toBe('16:00'); // 11:15 → 12:00 too soon
  });
});

function allKeys(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => allKeys(x, out));
  else if (v && typeof v === 'object' && !(v instanceof Date)) for (const [k, x] of Object.entries(v)) (out.add(k), allKeys(x, out));
  return out;
}

const dbUp = await Promise.race([
  prisma.$queryRaw`SELECT 1`.then(() => true),
  new Promise<boolean>((r) => setTimeout(() => r(false), 3000)),
]).catch(() => false);

const tag = `g9test-${Date.now()}`;
const ids = {
  booth: '', doctor: '', patient: '', other: '', sessions: [] as string[], cases: [] as string[],
  signedRx: '', draftRx: '', plan: '', draftPlan: '', reminders: {} as Record<string, string>,
};

describe.skipIf(!dbUp)('patient app data (DB)', () => {
  beforeAll(async () => {
    const booth = await prisma.booth.create({ data: { name: tag, siteType: 'AAM', state: 'T', district: 'T', lat: 0, lng: 0 } });
    const doctor = await prisma.doctor.create({
      data: { name: `${tag}-dr`, qualification: 'MBBS', registrationNumber: `${tag}/R`, council: 'T', specialties: [], languages: [], verified: true },
    });
    const patient = await prisma.patient.create({ data: { name: tag, age: 45, sex: 'MALE', phone: '9222222222', district: 'T', state: 'T' } });
    const other = await prisma.patient.create({ data: { name: `${tag}-o`, age: 30, sex: 'FEMALE', phone: '9333333333', district: 'T', state: 'T' } });
    Object.assign(ids, { booth: booth.id, doctor: doctor.id, patient: patient.id, other: other.id });

    const mkCase = async (complaint: string) => {
      const s = await prisma.boothSession.create({ data: { boothId: booth.id, patientId: patient.id } });
      const c = await prisma.case.create({
        data: {
          sessionId: s.id, patientId: patient.id, chiefComplaintEn: complaint, chiefComplaintOriginal: complaint,
          symptomJson: {}, assignedDoctorId: doctor.id,
          // Doctor-only material that must NEVER reach the patient (R3).
          considerations: { label: 'AI-generated considerations, not a diagnosis', items: [{ category: 'CARDIAC', rationale: 'SECRET-R3' }] },
          package: { oneLine: 'SECRET-PACKAGE' },
        },
      });
      ids.sessions.push(s.id);
      ids.cases.push(c.id);
      return c.id;
    };
    const signedCase = await mkCase('chest burning');
    const draftCase = await mkCase('knee pain');

    const signed = await prisma.prescription.create({
      data: {
        caseId: signedCase, doctorId: doctor.id, status: 'SIGNED', signedAt: new Date(), provisionalDiagnosis: 'SECRET-DX',
        advicePatient: 'Avoid spicy food', followUpDays: 14, dangerSignsPatient: ['Pain spreading to the arm'],
        items: {
          create: {
            medicineGeneric: 'Pantoprazole', strength: '40 mg', dose: '1 tablet', frequency: '1-0-0', timing: 'BEFORE_FOOD',
            durationDays: 14, instructionsPatient: 'Before breakfast', allowedAlternatives: ['Pantocid'],
          },
        },
      },
    });
    const draft = await prisma.prescription.create({
      data: {
        caseId: draftCase, doctorId: doctor.id, status: 'DRAFT', advicePatient: 'SECRET-DRAFT',
        items: { create: { medicineGeneric: 'SECRET-DRUG', dose: '1', frequency: '1-0-1', timing: 'ANY', durationDays: 3, allowedAlternatives: [] } },
      },
    });
    ids.signedRx = signed.id;
    ids.draftRx = draft.id;

    const today = startOfTodayIST();
    const plan = await prisma.followUpPlan.create({
      data: {
        patientId: patient.id, prescriptionId: signed.id, optedIn: true, checkinDays: [3, 7],
        reminders: {
          create: [
            { medicineName: 'Pantoprazole', dueAt: istAt(today, '08:00') },
            { medicineName: 'Pantoprazole', dueAt: istAt(new Date(today.getTime() + DAY), '08:00') },
            { medicineName: 'Pantoprazole', dueAt: istAt(new Date(today.getTime() + 2 * DAY), '08:00') },
            { medicineName: 'Pantoprazole', dueAt: istAt(new Date(today.getTime() - DAY), '08:00'), status: 'TAKEN' },
          ],
        },
      },
      include: { reminders: true },
    });
    const draftPlan = await prisma.followUpPlan.create({
      data: {
        patientId: patient.id, prescriptionId: draft.id, optedIn: true, checkinDays: [],
        reminders: { create: { medicineName: 'SECRET-DRUG', dueAt: istAt(today, '09:00') } },
      },
    });
    ids.plan = plan.id;
    ids.draftPlan = draftPlan.id;
    for (const r of plan.reminders) ids.reminders[r.dueAt.toISOString()] = r.id;
  });

  afterAll(async () => {
    const plans = [ids.plan, ids.draftPlan];
    await prisma.auditLog.deleteMany({ where: { actorId: { in: [ids.patient, ids.other] } } });
    await prisma.reminder.deleteMany({ where: { planId: { in: plans } } });
    await prisma.followUpPlan.deleteMany({ where: { id: { in: plans } } });
    await prisma.prescriptionItem.deleteMany({ where: { prescriptionId: { in: [ids.signedRx, ids.draftRx] } } });
    await prisma.prescription.deleteMany({ where: { id: { in: [ids.signedRx, ids.draftRx] } } });
    await prisma.appointment.deleteMany({ where: { patientId: ids.patient } });
    await prisma.case.deleteMany({ where: { id: { in: ids.cases } } });
    await prisma.boothSession.deleteMany({ where: { id: { in: ids.sessions } } });
    await prisma.patient.deleteMany({ where: { id: { in: [ids.patient, ids.other] } } });
    await prisma.doctor.deleteMany({ where: { id: ids.doctor } });
    await prisma.booth.deleteMany({ where: { id: ids.booth } });
    await prisma.$disconnect();
  });

  it('R3 + R4: history shows the signed prescription only and nothing doctor-only', async () => {
    const h = await patientHistory(ids.patient);
    expect(h.visits).toHaveLength(2);
    const withRx = h.visits.filter((v) => v.prescription);
    expect(withRx).toHaveLength(1);
    expect(withRx[0]!.prescription!.items[0]).toMatchObject({ medicineGeneric: 'Pantoprazole', instructions: 'Before breakfast' });
    expect(withRx[0]!.prescription!.dangerSigns).toEqual(['Pain spreading to the arm']);

    const keys = allKeys(h);
    for (const k of ['considerations', 'package', 'provisionalDiagnosis', 'symptomJson']) expect(keys.has(k), k).toBe(false);
    const text = JSON.stringify(h);
    for (const secret of ['SECRET-R3', 'SECRET-PACKAGE', 'SECRET-DX', 'SECRET-DRAFT', 'SECRET-DRUG']) expect(text).not.toContain(secret);
  });

  it("R4: today's list has only signed-plan reminders due today", async () => {
    const items = await patientToday(ids.patient);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ time: '08:00', medicines: 'Pantoprazole', status: 'PENDING' });
    expect(JSON.stringify(items)).not.toContain('SECRET-DRUG');
  });

  it('marking taken: own reminder for today only', async () => {
    const [item] = await patientToday(ids.patient);
    expect(await markReminderTaken(ids.other, item!.id)).toBe(false); // not theirs
    const tomorrowId = Object.entries(ids.reminders).sort()[2]?.[1];
    expect(await markReminderTaken(ids.patient, tomorrowId!)).toBe(false); // not today
    expect(await markReminderTaken(ids.patient, item!.id)).toBe(true);
    expect((await patientToday(ids.patient))[0]!.status).toBe('TAKEN');
  });

  it('reminder plans: change a call time and stop/start calls', async () => {
    const [plan] = await patientReminderPlans(ids.patient);
    expect(plan!.slots.map((s) => s.time)).toEqual(['08:00']); // future pending only; draft plan hidden
    expect(await patientReminderPlans(ids.other)).toEqual([]);

    expect(await moveReminderSlot(ids.other, ids.plan, '08:00', '09:30')).toBeNull(); // not theirs
    expect(await moveReminderSlot(ids.patient, ids.plan, '8am', '09:30')).toBeNull(); // bad format
    expect(await moveReminderSlot(ids.patient, ids.plan, '08:00', '09:30')).toBe(2); // tomorrow + day after
    expect((await patientReminderPlans(ids.patient))[0]!.slots.map((s) => s.time)).toEqual(['09:30']);

    expect(await setPlanActive(ids.other, ids.plan, false)).toBe(false);
    expect(await setPlanActive(ids.patient, ids.plan, false)).toBe(true);
    expect((await prisma.followUpPlan.findUnique({ where: { id: ids.plan } }))!.active).toBe(false);
    expect(await patientToday(ids.patient)).toEqual([]); // stopped plan → nothing due
    expect(await setPlanActive(ids.patient, ids.plan, true)).toBe(true);
  });

  it('booking: only offered slots and known specialties; booth = last visited booth', async () => {
    const [slot] = bookingSlots();
    expect(await createAppointment(ids.patient, { specialty: 'Astrology', mode: 'BOOTH', slotStart: slot! })).toBeNull();
    expect(await createAppointment(ids.patient, { specialty: 'Not sure', mode: 'BOOTH', slotStart: new Date(Date.now() + 3600_000 * 7.3) })).toBeNull();
    const a = await createAppointment(ids.patient, { specialty: 'Not sure', mode: 'BOOTH', slotStart: slot! });
    expect(a).toMatchObject({ specialty: 'Not sure', mode: 'BOOTH', status: 'BOOKED', booth: { name: tag } });
    const v = await createAppointment(ids.patient, { specialty: 'Cardiology', mode: 'HOME_VIDEO', slotStart: slot! });
    expect(v?.booth).toBeNull();
  });
});
