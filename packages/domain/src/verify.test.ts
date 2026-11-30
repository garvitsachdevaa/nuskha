// G10 tests: public QR verification shows minimal data; unsigned prescriptions look "not found" (R4).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nuskha/db';
import { verifyPrescription } from './verify';
import { countsByDay, teachBackOutcome } from './gov-stats';

describe('metric helpers', () => {
  it('teach-back outcome from CallLog.responses', () => {
    expect(teachBackOutcome(null)).toBeNull();
    expect(teachBackOutcome([{ stepId: 'repeat', result: 'NEXT' }])).toBeNull(); // never reached teach-back
    expect(teachBackOutcome([{ stepId: 'teachback', result: 'CORRECT' }])).toBe('PASS');
    expect(teachBackOutcome([{ stepId: 'teachback', result: 'WRONG' }, { stepId: 'teachback2', result: 'CORRECT' }])).toBe('PASS');
    expect(teachBackOutcome([{ stepId: 'teachback', result: 'WRONG' }, { stepId: 'teachback2', result: 'UNCLEAR' }])).toBe('FAIL');
    expect(teachBackOutcome([{ stepId: 'teachback' }, 'junk', 42])).toBeNull(); // malformed entries ignored
  });

  it('counts per IST day, zero-filled, oldest first', () => {
    const now = new Date('2026-11-29T06:00:00Z'); // 11:30 IST, 29 Nov
    const out = countsByDay(
      [
        new Date('2026-11-29T01:00:00Z'), // 29 Nov IST
        new Date('2026-11-28T19:00:00Z'), // 00:30 IST 29 Nov
        new Date('2026-11-28T18:00:00Z'), // 23:30 IST 28 Nov
        new Date('2026-11-01T00:00:00Z'), // outside the window
      ],
      now,
      3,
    );
    expect(out).toEqual([
      { date: '2026-11-27', count: 0 },
      { date: '2026-11-28', count: 1 },
      { date: '2026-11-29', count: 2 },
    ]);
  });
});

const dbUp = await Promise.race([
  prisma.$queryRaw`SELECT 1`.then(() => true),
  new Promise<boolean>((r) => setTimeout(() => r(false), 3000)),
]).catch(() => false);

const tag = `g10test-${Date.now()}`;
const ids = { booth: '', doctor: '', patient: '', sessions: [] as string[], cases: [] as string[], signed: '', draft: '', signedToken: '', draftToken: '' };

describe.skipIf(!dbUp)('verifyPrescription (DB)', () => {
  beforeAll(async () => {
    const booth = await prisma.booth.create({ data: { name: tag, siteType: 'AAM', state: 'T', district: 'T', lat: 0, lng: 0 } });
    const doctor = await prisma.doctor.create({
      data: { name: 'Dr. Verify', qualification: 'MBBS', registrationNumber: 'TSMC/V1', council: 'Telangana State Medical Council', specialties: [], languages: [] },
    });
    const patient = await prisma.patient.create({
      data: { name: 'SECRET-NAME', age: 50, sex: 'MALE', phone: '9444444444', village: 'SECRET-VILLAGE', district: 'T', state: 'T' },
    });
    Object.assign(ids, { booth: booth.id, doctor: doctor.id, patient: patient.id });
    for (const [key, status] of [['signed', 'SIGNED'], ['draft', 'DRAFT']] as const) {
      const s = await prisma.boothSession.create({ data: { boothId: booth.id, patientId: patient.id } });
      const c = await prisma.case.create({
        data: { sessionId: s.id, patientId: patient.id, chiefComplaintEn: 'SECRET-COMPLAINT', chiefComplaintOriginal: 'x', symptomJson: {} },
      });
      const rx = await prisma.prescription.create({
        data: {
          caseId: c.id, doctorId: doctor.id, status, signedAt: status === 'SIGNED' ? new Date() : null,
          provisionalDiagnosis: 'SECRET-DIAGNOSIS', adviceEn: 'SECRET-ADVICE',
          items: { create: { medicineGeneric: 'Paracetamol', strength: '500 mg', dose: '1 tablet', frequency: '1-0-1', timing: 'AFTER_FOOD', durationDays: 3, allowedAlternatives: ['Dolo'], instructionsEn: 'SECRET-INSTRUCTION' } },
        },
      });
      ids.sessions.push(s.id);
      ids.cases.push(c.id);
      ids[key] = rx.id;
      ids[`${key}Token`] = rx.qrToken;
    }
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { entityId: { in: [ids.signed, ids.draft] } } });
    await prisma.prescriptionItem.deleteMany({ where: { prescriptionId: { in: [ids.signed, ids.draft] } } });
    await prisma.prescription.deleteMany({ where: { id: { in: [ids.signed, ids.draft] } } });
    await prisma.case.deleteMany({ where: { id: { in: ids.cases } } });
    await prisma.boothSession.deleteMany({ where: { id: { in: ids.sessions } } });
    await prisma.patient.deleteMany({ where: { id: ids.patient } });
    await prisma.doctor.deleteMany({ where: { id: ids.doctor } });
    await prisma.booth.deleteMany({ where: { id: ids.booth } });
    await prisma.$disconnect();
  });

  it('a signed prescription shows only doctor, registration, date, medicines, Rx number, facility and a minimal match key', async () => {
    const r = await verifyPrescription(ids.signedToken);
    expect(r.found).toBe(true);
    if (!r.found) return;
    expect(Object.keys(r).sort()).toEqual(['council', 'doctorName', 'facility', 'found', 'medicines', 'patient', 'registrationNumber', 'rxNo', 'signedAt', 'validUntil']);
    // Match key only: initials, age, sex. Never the name, phone or address (checked below).
    expect(Object.keys(r.patient).sort()).toEqual(['age', 'initials', 'sex']);
    expect(r).toMatchObject({ doctorName: 'Dr. Verify', registrationNumber: 'TSMC/V1' });
    expect(r.medicines[0]).toMatchObject({ medicineGeneric: 'Paracetamol', frequency: '1-0-1', durationDays: 3, allowedAlternatives: ['Dolo'] });
    const text = JSON.stringify(r);
    for (const s of ['SECRET-NAME', '9444444444', 'SECRET-VILLAGE', 'SECRET-COMPLAINT', 'SECRET-DIAGNOSIS', 'SECRET-ADVICE', 'SECRET-INSTRUCTION']) {
      expect(text).not.toContain(s);
    }
    expect(await prisma.auditLog.count({ where: { entityId: ids.signed, action: 'RX_VERIFIED' } })).toBe(1);
  });

  it('an unsigned (draft) prescription is reported as not found (R4)', async () => {
    expect(await verifyPrescription(ids.draftToken)).toEqual({ found: false });
  });

  it('unknown or malformed tokens are not found', async () => {
    expect(await verifyPrescription('zzzzzzzzzzzzzzzzzzzzzzzzz')).toEqual({ found: false });
    expect(await verifyPrescription("'; drop table x; --")).toEqual({ found: false });
  });
});
