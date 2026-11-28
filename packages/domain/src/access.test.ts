// G6 tests: time-bound access grants (R11) and consent records (R12).
// Needs Postgres (pnpm db:up). Skipped automatically when the DB is unreachable.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nuskha/db';
import {
  grantAccess,
  canAccessCase,
  revokeAccess,
  requestAccess,
  answerAccessRequest,
  recordConsent,
  hasConsent,
} from './index';

const dbUp = await Promise.race([
  prisma.$queryRaw`SELECT 1`.then(() => true),
  new Promise<boolean>((r) => setTimeout(() => r(false), 3000)),
]).catch(() => false);

const tag = `g6test-${Date.now()}`;
const ids = { booth: '', patient: '', other: '', doctor: '', session: '', case: '' };

describe.skipIf(!dbUp)('access grants and consent (DB)', () => {
  beforeAll(async () => {
    const booth = await prisma.booth.create({
      data: { name: tag, siteType: 'OTHER', state: 'T', district: 'T', lat: 0, lng: 0 },
    });
    const patient = await prisma.patient.create({
      data: { name: tag, age: 40, sex: 'MALE', phone: '9999999999', district: 'T', state: 'T' },
    });
    const other = await prisma.patient.create({
      data: { name: `${tag}-other`, age: 30, sex: 'FEMALE', phone: '9999999998', district: 'T', state: 'T' },
    });
    const doctor = await prisma.doctor.create({
      data: { name: tag, qualification: 'MBBS', registrationNumber: 'T/1', council: 'T', specialties: [], languages: [] },
    });
    const session = await prisma.boothSession.create({ data: { boothId: booth.id, patientId: patient.id } });
    const c = await prisma.case.create({
      data: {
        sessionId: session.id, patientId: patient.id,
        chiefComplaintEn: 'test', chiefComplaintOriginal: 'test', symptomJson: {},
      },
    });
    Object.assign(ids, {
      booth: booth.id, patient: patient.id, other: other.id, doctor: doctor.id, session: session.id, case: c.id,
    });
  });

  afterAll(async () => {
    // Test data only. (Product code never deletes records.)
    const grants = await prisma.accessGrant.findMany({ where: { caseId: ids.case }, select: { id: true } });
    const consents = await prisma.consent.findMany({
      where: { OR: [{ patientId: ids.patient }, { sessionId: ids.session }] }, select: { id: true },
    });
    const calls = await prisma.callLog.findMany({ where: { patientId: ids.patient }, select: { id: true } });
    await prisma.auditLog.deleteMany({
      where: {
        entityId: { in: [ids.case, ...grants.map((g) => g.id), ...consents.map((c) => c.id), ...calls.map((c) => c.id)] },
      },
    });
    await prisma.accessGrant.deleteMany({ where: { caseId: ids.case } });
    await prisma.consent.deleteMany({ where: { id: { in: consents.map((c) => c.id) } } });
    await prisma.callLog.deleteMany({ where: { patientId: ids.patient } });
    await prisma.case.deleteMany({ where: { id: ids.case } });
    await prisma.boothSession.deleteMany({ where: { id: ids.session } });
    await prisma.patient.deleteMany({ where: { id: { in: [ids.patient, ids.other] } } });
    await prisma.doctor.deleteMany({ where: { id: ids.doctor } });
    await prisma.booth.deleteMany({ where: { id: ids.booth } });
    await prisma.$disconnect();
  });

  it('a fresh grant allows access for ACCESS_HOURS and is audit-logged', async () => {
    const g = await grantAccess(ids.case, ids.doctor, 'assignment');
    const hours = (g.expiresAt.getTime() - g.grantedAt.getTime()) / 3_600_000;
    expect(hours).toBe(Number(process.env.ACCESS_HOURS ?? 24));
    expect(await canAccessCase(ids.doctor, ids.case)).toBe(true);
    expect(await prisma.auditLog.count({ where: { entityId: g.id, action: 'ACCESS_GRANTED' } })).toBe(1);
    await prisma.accessGrant.delete({ where: { id: g.id } }); // reset for next tests
  });

  it('an expired grant denies access, but the case still exists (R11)', async () => {
    const g = await grantAccess(ids.case, ids.doctor, 'assignment');
    // Expired 2 hours ago: past the 30-minute grace period.
    await prisma.accessGrant.update({ where: { id: g.id }, data: { expiresAt: new Date(Date.now() - 2 * 3_600_000) } });
    expect(await canAccessCase(ids.doctor, ids.case)).toBe(false);
    expect(await prisma.case.findUnique({ where: { id: ids.case } })).not.toBeNull();
    expect(await prisma.accessGrant.findUnique({ where: { id: g.id } })).not.toBeNull();
  });

  it('within the grace period after expiry, access is still allowed', async () => {
    const g = await grantAccess(ids.case, ids.doctor, 'assignment');
    await prisma.accessGrant.update({ where: { id: g.id }, data: { expiresAt: new Date(Date.now() - 10 * 60_000) } });
    expect(await canAccessCase(ids.doctor, ids.case)).toBe(true);
    await prisma.accessGrant.update({ where: { id: g.id }, data: { revokedAt: new Date() } });
  });

  it('a revoked grant denies access; only the owning patient can revoke', async () => {
    const g = await grantAccess(ids.case, ids.doctor, 'assignment');
    expect(await canAccessCase(ids.doctor, ids.case)).toBe(true);
    expect(await revokeAccess(g.id, ids.other)).toBe(false); // someone else's grant
    expect(await canAccessCase(ids.doctor, ids.case)).toBe(true);
    expect(await revokeAccess(g.id, ids.patient)).toBe(true);
    expect(await canAccessCase(ids.doctor, ids.case)).toBe(false);
    expect(await prisma.case.findUnique({ where: { id: ids.case } })).not.toBeNull();
  });

  it('requestAccess creates one pending CONSENT call; accepting it grants access', async () => {
    expect(await canAccessCase(ids.doctor, ids.case)).toBe(false);
    const call = await requestAccess(ids.case, ids.doctor);
    expect(call.type).toBe('CONSENT');
    expect(call.status).toBe('QUEUED');
    expect((await requestAccess(ids.case, ids.doctor)).id).toBe(call.id); // re-used, not duplicated
    expect(await answerAccessRequest(call.id, ids.other, true)).toBeNull(); // not their request
    const res = await answerAccessRequest(call.id, ids.patient, true);
    expect(res?.accepted).toBe(true);
    expect(await canAccessCase(ids.doctor, ids.case)).toBe(true);
    expect(await answerAccessRequest(call.id, ids.patient, true)).toBeNull(); // already answered
  });

  it('consent is required before hasConsent returns true (R12)', async () => {
    expect(await hasConsent({ sessionId: ids.session }, 'DATA')).toBe(false);
    expect(await hasConsent({ patientId: ids.patient }, 'RADAR')).toBe(false);

    await recordConsent({
      sessionId: ids.session, type: 'DATA', granted: true, language: 'te-IN', textVersion: 'v1', capturedVia: 'BUTTON',
    });
    expect(await hasConsent({ sessionId: ids.session }, 'DATA')).toBe(true);
    // Captured in the patient's booth session → counts for the patient too.
    expect(await hasConsent({ patientId: ids.patient }, 'DATA')).toBe(true);
    // Other types are independent.
    expect(await hasConsent({ sessionId: ids.session }, 'CALLS')).toBe(false);
  });

  it('a refusal is stored and the latest answer wins (withdrawal)', async () => {
    await recordConsent({
      patientId: ids.patient, type: 'CALLS', granted: true, language: 'te-IN', textVersion: 'v1', capturedVia: 'VOICE',
    });
    expect(await hasConsent({ patientId: ids.patient }, 'CALLS')).toBe(true);
    await new Promise((r) => setTimeout(r, 5)); // distinct createdAt
    await recordConsent({
      patientId: ids.patient, type: 'CALLS', granted: false, language: 'te-IN', textVersion: 'v1', capturedVia: 'VOICE',
    });
    expect(await hasConsent({ patientId: ids.patient }, 'CALLS')).toBe(false);
    expect(await prisma.consent.count({ where: { patientId: ids.patient, type: 'CALLS' } })).toBe(2); // history kept
  });

  it('consent records store type, language, text version, method and time', async () => {
    const c = await recordConsent({
      sessionId: ids.session, type: 'RADAR', granted: true, language: 'hi-IN', textVersion: 'v1', capturedVia: 'THUMB',
    });
    expect(c).toMatchObject({ type: 'RADAR', language: 'hi-IN', textVersion: 'v1', capturedVia: 'THUMB', granted: true });
    expect(c.createdAt).toBeInstanceOf(Date);
    await expect(
      recordConsent({ sessionId: ids.session, type: 'DATA', granted: true, language: 'te-IN', textVersion: 'v99', capturedVia: 'BUTTON' }),
    ).rejects.toThrow(/Unknown consent text/);
    await expect(
      recordConsent({ type: 'DATA', granted: true, language: 'te-IN', textVersion: 'v1', capturedVia: 'BUTTON' }),
    ).rejects.toThrow(/patientId or a sessionId/);
  });
});

if (!dbUp) {
  describe('access grants and consent (DB)', () => {
    it.skip('skipped: Postgres not reachable (run `pnpm db:up`)', () => {});
  });
}
