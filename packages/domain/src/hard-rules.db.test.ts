// A9 R4 (DB): no explanation call and no reminder plan before the doctor signs. Skipped without Postgres.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nuskha/db';
import { startRxExplainCall, createPlanFromPrescription, readScript } from './index';

const dbUp = await Promise.race([
  prisma.$queryRaw`SELECT 1`.then(() => true),
  new Promise<boolean>((r) => setTimeout(() => r(false), 3000)),
]).catch(() => false);

const tag = `a9-${Date.now()}`;
const ids = { booth: '', patient: '', doctor: '', session: '', case: '', rx: '' };

describe.skipIf(!dbUp)('R4: nothing reaches the patient before signing (DB)', () => {
  beforeAll(async () => {
    process.env.TELEPHONY_PROVIDER = 'mock';
    const booth = await prisma.booth.create({ data: { name: tag, siteType: 'OTHER', state: 'T', district: 'T', lat: 0, lng: 0 } });
    const patient = await prisma.patient.create({ data: { name: `${tag} Patient`, age: 40, sex: 'MALE', phone: '9999990000', district: 'T', state: 'T', preferredLanguage: 'en-IN' } });
    const doctor = await prisma.doctor.create({ data: { name: tag, qualification: 'MBBS', registrationNumber: 'T/1', council: 'T', specialties: [], languages: [] } });
    const session = await prisma.boothSession.create({ data: { boothId: booth.id, patientId: patient.id } });
    const c = await prisma.case.create({ data: { sessionId: session.id, patientId: patient.id, chiefComplaintEn: 'x', chiefComplaintOriginal: 'x', symptomJson: {} } });
    await prisma.consent.create({ data: { patientId: patient.id, sessionId: session.id, type: 'CALLS', granted: true, language: 'en-IN', textVersion: 'v1', capturedVia: 'VOICE' } });
    const rx = await prisma.prescription.create({
      data: {
        caseId: c.id, doctorId: doctor.id, status: 'DRAFT',
        callScript: { language: 'en-IN', segments: [{ id: 'closing', text: 'Thank you.' }] },
        items: { create: [{ medicineGeneric: 'Paracetamol', dose: '1 tablet', frequency: '1-0-1', timing: 'AFTER_FOOD', durationDays: 3, allowedAlternatives: [], confirmedByDoctor: true }] },
      },
    });
    Object.assign(ids, { booth: booth.id, patient: patient.id, doctor: doctor.id, session: session.id, case: c.id, rx: rx.id });
  });

  afterAll(async () => {
    if (!ids.rx) return;
    await prisma.reminder.deleteMany({ where: { plan: { prescriptionId: ids.rx } } });
    await prisma.followUpPlan.deleteMany({ where: { prescriptionId: ids.rx } });
    await prisma.callLog.deleteMany({ where: { patientId: ids.patient } });
    await prisma.prescriptionItem.deleteMany({ where: { prescriptionId: ids.rx } });
    await prisma.prescription.deleteMany({ where: { id: ids.rx } });
    await prisma.consent.deleteMany({ where: { patientId: ids.patient } });
    await prisma.case.deleteMany({ where: { id: ids.case } });
    await prisma.boothSession.deleteMany({ where: { id: ids.session } });
    await prisma.doctor.deleteMany({ where: { id: ids.doctor } });
    await prisma.patient.deleteMany({ where: { id: ids.patient } });
    await prisma.booth.deleteMany({ where: { id: ids.booth } });
  });

  it('a DRAFT prescription never gets an explanation call or a reminder plan', async () => {
    expect(await startRxExplainCall(ids.rx, async () => '')).toEqual({ skipped: 'NOT_SIGNED' });
    await expect(createPlanFromPrescription(ids.rx)).rejects.toThrow(/signed/);
    expect(await prisma.callLog.count({ where: { patientId: ids.patient } })).toBe(0);
  });

  it('after signing, the call is created and starts with the disclosure (R14)', async () => {
    await prisma.prescription.update({ where: { id: ids.rx }, data: { status: 'SIGNED', signedAt: new Date() } });
    const r = await startRxExplainCall(ids.rx, async () => '');
    expect('callId' in r).toBe(true);
    const call = await prisma.callLog.findFirstOrThrow({ where: { patientId: ids.patient, type: 'RX_EXPLAIN' } });
    expect(call.createdAt.getTime()).toBeGreaterThanOrEqual((await prisma.prescription.findUniqueOrThrow({ where: { id: ids.rx } })).signedAt!.getTime());
    expect(readScript(call)!.steps[0]!.id).toBe('disclose');
    expect(await startRxExplainCall(ids.rx, async () => '')).toEqual({ skipped: 'ALREADY_EXISTS' });
  });
});
