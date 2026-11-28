// G7 tests: government dashboard numbers + R13 (no patient identifiers in gov payloads).
// Pure helpers always run; DB tests skip automatically when Postgres is unreachable.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nuskha/db';
import { boothRows, doctorRows, govMetrics, isSlaBreach, median, startOfTodayIST } from './gov-stats';

const MIN = 60_000;

describe('gov-stats helpers', () => {
  it('median', () => {
    expect(median([])).toBeNull();
    expect(median([5])).toBe(5);
    expect(median([9, 1, 5])).toBe(5);
    expect(median([1, 2, 3, 10])).toBe(2.5);
  });

  it('startOfTodayIST is Indian midnight', () => {
    // 2026-11-29 02:00 IST == 2026-11-28 20:30 UTC → IST midnight = 2026-11-28 18:30 UTC
    expect(startOfTodayIST(new Date('2026-11-28T20:30:00Z')).toISOString()).toBe('2026-11-28T18:30:00.000Z');
    // 2026-11-29 23:00 IST == 17:30 UTC → same IST day
    expect(startOfTodayIST(new Date('2026-11-29T17:30:00Z')).toISOString()).toBe('2026-11-28T18:30:00.000Z');
  });

  it('isSlaBreach: late open or still unopened past deadline', () => {
    const now = new Date('2026-11-29T10:00:00Z');
    const due = new Date('2026-11-29T09:00:00Z');
    expect(isSlaBreach({ assignedAt: null, openedAt: null, slaDueAt: null }, now)).toBe(false);
    expect(isSlaBreach({ assignedAt: null, openedAt: new Date('2026-11-29T08:59:00Z'), slaDueAt: due }, now)).toBe(false);
    expect(isSlaBreach({ assignedAt: null, openedAt: new Date('2026-11-29T09:05:00Z'), slaDueAt: due }, now)).toBe(true);
    expect(isSlaBreach({ assignedAt: null, openedAt: null, slaDueAt: due }, now)).toBe(true);
  });
});

/** Every key anywhere in a JSON value. */
function allKeys(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => allKeys(x, out));
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      out.add(k);
      allKeys(x, out);
    }
  }
  return out;
}
const PATIENT_KEYS = ['patientId', 'patient', 'patients', 'phone', 'abhaId', 'village', 'age', 'sex'];

const dbUp = await Promise.race([
  prisma.$queryRaw`SELECT 1`.then(() => true),
  new Promise<boolean>((r) => setTimeout(() => r(false), 3000)),
]).catch(() => false);

const tag = `g7test-${Date.now()}`;
const ids = { booth: '', doctor: '', patient: '', sessions: [] as string[], cases: [] as string[] };

describe.skipIf(!dbUp)('gov dashboard data (DB)', () => {
  beforeAll(async () => {
    const now = Date.now();
    const booth = await prisma.booth.create({
      data: { name: tag, siteType: 'AAM', state: 'T', district: 'T', lat: 17, lng: 79 },
    });
    const doctor = await prisma.doctor.create({
      data: {
        name: tag, qualification: 'MBBS', registrationNumber: `${tag}/1`, council: 'T',
        specialties: ['General Medicine'], languages: ['te-IN'], verified: true, available: true, maxQueue: 5,
      },
    });
    const patient = await prisma.patient.create({
      data: { name: `${tag}-patient`, age: 50, sex: 'FEMALE', phone: '9111111111', district: 'T', state: 'T' },
    });
    // Three cases at this booth today, all assigned to the test doctor:
    //  A: opened 4 min after assignment, within SLA          → response 4
    //  B: opened 20 min after assignment, past 15-min SLA    → response 20, breach
    //  C: emergency, still unopened, in queue, within SLA    → queue 1
    const specs = [
      { emergency: false, urgency: 'ROUTINE', status: 'IN_REVIEW', assignAgo: 30, openAfter: 4, slaMin: 15 },
      { emergency: false, urgency: 'ROUTINE', status: 'SIGNED', assignAgo: 60, openAfter: 20, slaMin: 15 },
      { emergency: true, urgency: 'EMERGENCY', status: 'ASSIGNED', assignAgo: 1, openAfter: null, slaMin: 2 },
    ] as const;
    for (const s of specs) {
      const assignedAt = new Date(now - s.assignAgo * MIN);
      const session = await prisma.boothSession.create({
        data: { boothId: booth.id, patientId: patient.id, emergency: s.emergency, startedAt: new Date(assignedAt.getTime() - 5 * MIN) },
      });
      const c = await prisma.case.create({
        data: {
          sessionId: session.id, patientId: patient.id, chiefComplaintEn: tag, chiefComplaintOriginal: tag,
          symptomJson: {}, urgency: s.urgency, status: s.status, assignedDoctorId: doctor.id,
          createdAt: assignedAt, assignedAt,
          openedAt: s.openAfter === null ? null : new Date(assignedAt.getTime() + s.openAfter * MIN),
          slaDueAt: new Date(assignedAt.getTime() + s.slaMin * MIN),
        },
      });
      ids.sessions.push(session.id);
      ids.cases.push(c.id);
    }
    Object.assign(ids, { booth: booth.id, doctor: doctor.id, patient: patient.id });
  });

  afterAll(async () => {
    await prisma.case.deleteMany({ where: { id: { in: ids.cases } } });
    await prisma.boothSession.deleteMany({ where: { id: { in: ids.sessions } } });
    await prisma.patient.deleteMany({ where: { id: ids.patient } });
    await prisma.doctor.deleteMany({ where: { id: ids.doctor } });
    await prisma.booth.deleteMany({ where: { id: ids.booth } });
    await prisma.$disconnect();
  });

  it('doctor row: queue, cases today, median response, SLA breaches', async () => {
    const row = (await doctorRows()).find((d) => d.id === ids.doctor)!;
    expect(row.queueSize).toBe(2); // IN_REVIEW + ASSIGNED (SIGNED is done)
    expect(row.casesToday).toBe(3);
    expect(row.medianResponseMinutes).toBe(12); // median of [4, 20]
    expect(row.slaBreaches).toBe(1);
  });

  it('booth row: sessions, emergencies and average wait today', async () => {
    const row = (await boothRows()).find((b) => b.id === ids.booth)!;
    expect(row.sessionsToday).toBe(3);
    expect(row.emergenciesToday).toBe(1);
    expect(row.avgWaitMinutes).toBe(12); // (4 + 20) / 2, unopened case excluded
  });

  it('metrics include the test cases', async () => {
    const m = await govMetrics();
    expect(m.consultsToday).toBeGreaterThanOrEqual(3);
    expect(m.emergenciesToday).toBeGreaterThanOrEqual(1);
    expect(m.slaBreachesToday).toBeGreaterThanOrEqual(1);
    expect(m.booths.total).toBeGreaterThanOrEqual(1);
  });

  it('R13: no patient identifiers in any gov payload', async () => {
    const payload = { doctors: await doctorRows(), booths: await boothRows(), metrics: await govMetrics() };
    const keys = allKeys(payload);
    for (const k of PATIENT_KEYS) expect(keys.has(k), `key "${k}" must not appear`).toBe(false);
    const text = JSON.stringify(payload);
    expect(text).not.toContain(`${tag}-patient`);
    expect(text).not.toContain('9111111111');
    expect(text).not.toContain('9000000001'); // seeded patient phone
  });
});
