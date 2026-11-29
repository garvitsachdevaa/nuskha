// Cross-team hard-rule sweep (G11). Imports the response builders each module uses and checks:
//   R3  no doctor-only material (considerations, case package, diagnosis) in patient / booth / telephony payloads
//   R4  nothing medical reaches the patient before the doctor signs
//   R13 government / radar responses: anonymised, aggregated, k_min suppression
// Uses each owner's own helpers (Dev: toBoothSafe; Abhinav: printAccess) plus whole-database invariants,
// so after `pnpm smoke` it also checks the real booth lines and call scripts the smoke run produced.
// Needs Postgres (pnpm db:up); skipped automatically when it is unreachable.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma, isoWeek, Prisma } from '@nuskha/db';
import { printAccess } from '../apps/web/app/rx/_lib/print-access';
import {
  toBoothSafe,
  boothRows,
  doctorRows,
  govMetrics,
  patientAccessList,
  patientHistory,
  patientReminderPlans,
  patientToday,
  radarCells,
  radarConfig,
  verifyPrescription,
} from '@nuskha/domain';

// ---------------------------------------------------------------- helpers

/** Every object key anywhere in a value (Dates are leaves). */
function allKeys(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => allKeys(x, out));
  else if (v && typeof v === 'object' && !(v instanceof Date)) {
    for (const [k, x] of Object.entries(v)) {
      out.add(k);
      allKeys(x, out);
    }
  }
  return out;
}
function expectNoKeys(payload: unknown, banned: string[], what: string) {
  const keys = allKeys(payload);
  for (const k of banned) expect(keys.has(k), `${what} must not contain key "${k}"`).toBe(false);
}
function expectNoText(payload: unknown, banned: string[], what: string) {
  const text = JSON.stringify(payload);
  for (const s of banned) expect(text.includes(s), `${what} must not contain "${s}"`).toBe(false);
}

const DOCTOR_ONLY_KEYS = ['considerations', 'package', 'provisionalDiagnosis', 'symptomJson', 'highlights'];
// (Not "name": booths and doctors have names. Patient names are caught by the text check instead.)
const PATIENT_ID_KEYS = ['patientId', 'patient', 'patients', 'phone', 'abhaId', 'village', 'age'];

/**
 * Deletes everything a hard-rule fixture created, found by its tag (not by collected ids), so a fixture
 * that crashed halfway is still cleaned up. `prefix` = one run's tag, or 'HR' for every past run.
 */
async function cleanupHardRuleFixtures(prefix: string) {
  const patients = (await prisma.patient.findMany({ where: { name: { startsWith: prefix } }, select: { id: true } })).map((p) => p.id);
  const booths = (await prisma.booth.findMany({ where: { name: { startsWith: prefix } }, select: { id: true } })).map((b) => b.id);
  const doctors = (await prisma.doctor.findMany({ where: { name: { startsWith: prefix } }, select: { id: true } })).map((d) => d.id);
  const cases = (await prisma.case.findMany({ where: { patientId: { in: patients } }, select: { id: true } })).map((c) => c.id);
  const rx = (await prisma.prescription.findMany({ where: { caseId: { in: cases } }, select: { id: true } })).map((r) => r.id);
  const plans = (await prisma.followUpPlan.findMany({ where: { patientId: { in: patients } }, select: { id: true } })).map((p) => p.id);
  const alerts = (await prisma.radarAlert.findMany({ where: { district: { startsWith: prefix } }, select: { id: true } })).map((a) => a.id);
  await prisma.auditLog.deleteMany({ where: { OR: [{ entityId: { in: [...rx, ...alerts, ...cases] } }, { actorId: { in: patients } }] } });
  await prisma.reminder.deleteMany({ where: { planId: { in: plans } } });
  await prisma.followUpPlan.deleteMany({ where: { id: { in: plans } } });
  await prisma.prescriptionItem.deleteMany({ where: { prescriptionId: { in: rx } } });
  await prisma.prescription.deleteMany({ where: { id: { in: rx } } });
  await prisma.accessGrant.deleteMany({ where: { caseId: { in: cases } } });
  await prisma.case.deleteMany({ where: { id: { in: cases } } });
  await prisma.boothSession.deleteMany({ where: { OR: [{ patientId: { in: patients } }, { boothId: { in: booths } }] } });
  await prisma.radarAlert.deleteMany({ where: { id: { in: alerts } } });
  await prisma.radarEvent.deleteMany({ where: { district: { startsWith: prefix } } });
  await prisma.patient.deleteMany({ where: { id: { in: patients } } });
  await prisma.doctor.deleteMany({ where: { id: { in: doctors } } });
  await prisma.booth.deleteMany({ where: { id: { in: booths } } });
}

// ---------------------------------------------------------------- fixture

const dbUp = await Promise.race([
  prisma.$queryRaw`SELECT 1`.then(() => true),
  new Promise<boolean>((r) => setTimeout(() => r(false), 3000)),
]).catch(() => false);

const T = `HR${Date.now()}`;
const SECRET = {
  name: `${T}-SECRET-NAME`,
  phone: '9555555555',
  village: `${T}-SECRET-VILLAGE`,
  rationale: `${T}-SECRET-CONSIDERATION`,
  oneLine: `${T}-SECRET-PACKAGE`,
  diagnosis: `${T}-SECRET-DIAGNOSIS`,
  draftDrug: `${T}-SECRET-DRAFT-DRUG`,
};
const ids = {
  booth: '', doctor: '', patient: '', sessions: [] as string[], cases: [] as string[],
  signedRx: '', draftRx: '', signedToken: '', draftToken: '', plans: [] as string[], alert: '',
};

describe.skipIf(!dbUp)('hard rules (DB)', () => {
  beforeAll(async () => {
    await cleanupHardRuleFixtures('HR'); // leftovers from any earlier crashed run
    const booth = await prisma.booth.create({
      data: { name: `${T}-booth`, siteType: 'AAM', state: 'Telangana', district: `${T}-district`, block: `${T}-block`, lat: 17, lng: 79 },
    });
    const doctor = await prisma.doctor.create({
      data: { name: `${T}-dr`, qualification: 'MBBS', registrationNumber: `${T}/1`, council: 'T', specialties: ['General Medicine'], languages: ['te-IN'], verified: true, available: true },
    });
    const patient = await prisma.patient.create({
      data: { name: SECRET.name, age: 45, sex: 'MALE', phone: SECRET.phone, village: SECRET.village, district: `${T}-district`, state: 'Telangana' },
    });
    Object.assign(ids, { booth: booth.id, doctor: doctor.id, patient: patient.id });

    const mkCase = async (status: 'SIGNED' | 'DRAFT') => {
      const s = await prisma.boothSession.create({ data: { boothId: booth.id, patientId: patient.id, startedAt: new Date() } });
      const now = new Date();
      const c = await prisma.case.create({
        data: {
          sessionId: s.id, patientId: patient.id, chiefComplaintEn: 'chest burning', chiefComplaintOriginal: 'chest burning',
          symptomJson: { symptoms: [{ name: 'chest burning' }], associated: [], negatives: [] },
          package: { oneLine: SECRET.oneLine, highlights: [] },
          considerations: { label: 'AI-generated considerations, not a diagnosis', items: [{ category: 'CARDIAC', rationale: SECRET.rationale }] },
          assignedDoctorId: doctor.id, assignedAt: now, openedAt: now, createdAt: now,
          status: status === 'SIGNED' ? 'SIGNED' : 'RX_DRAFTED',
        },
      });
      const rx = await prisma.prescription.create({
        data: {
          caseId: c.id, doctorId: doctor.id, status, signedAt: status === 'SIGNED' ? now : null,
          provisionalDiagnosis: SECRET.diagnosis, advicePatient: 'Avoid spicy food',
          items: {
            create: {
              medicineGeneric: status === 'SIGNED' ? 'Pantoprazole' : SECRET.draftDrug,
              dose: '1 tablet', frequency: '1-0-0', timing: 'BEFORE_FOOD', durationDays: 5, allowedAlternatives: [],
            },
          },
        },
      });
      const plan = await prisma.followUpPlan.create({
        data: {
          patientId: patient.id, prescriptionId: rx.id, optedIn: true, checkinDays: [],
          reminders: {
            create: [
              { medicineName: status === 'SIGNED' ? 'Pantoprazole' : SECRET.draftDrug, dueAt: new Date(Date.now() + 2 * 3600_000) },
              { medicineName: status === 'SIGNED' ? 'Pantoprazole' : SECRET.draftDrug, dueAt: new Date(Date.now() + 26 * 3600_000) },
            ],
          },
        },
      });
      await prisma.accessGrant.create({ data: { caseId: c.id, doctorId: doctor.id, expiresAt: new Date(Date.now() + 3600_000), reason: 'test' } });
      ids.sessions.push(s.id);
      ids.cases.push(c.id);
      ids.plans.push(plan.id);
      return rx;
    };
    const signed = await mkCase('SIGNED');
    const draft = await mkCase('DRAFT');
    Object.assign(ids, { signedRx: signed.id, draftRx: draft.id, signedToken: signed.qrToken, draftToken: draft.qrToken });

    // Radar: one visible cell (k_min cases) and one that must be suppressed (k_min - 1).
    const { kMin } = radarConfig();
    const ev = (cluster: string, n: number) =>
      Array.from({ length: n }, (_, i) => {
        const at = new Date(Date.now() - (i + 1) * 3600_000);
        return { state: 'Telangana', district: `${T}-district`, block: `${T}-block`, cluster, ageBand: '30-44', sex: 'MALE' as const, week: isoWeek(at), createdAt: at };
      });
    await prisma.radarEvent.createMany({ data: [...ev('FEVER_RASH', kMin), ...ev('COUGH', kMin - 1)] });
    const alert = await prisma.radarAlert.create({
      data: { district: `${T}-district`, areaCode: `${T}-block`, cluster: 'FEVER_RASH', windowDays: 7, observed: kMin, baseline: 1, ratio: kMin },
    });
    ids.alert = alert.id;
  });

  afterAll(async () => {
    await cleanupHardRuleFixtures(T);
    await prisma.$disconnect();
  });

  // ------------------------------------------------------------ R3

  describe('R3: no doctor-only material outside the doctor app', () => {
    it('patient app payloads (history, today, reminders, access)', async () => {
      const payloads = {
        history: await patientHistory(ids.patient),
        today: await patientToday(ids.patient),
        reminders: await patientReminderPlans(ids.patient),
        access: await patientAccessList(ids.patient),
      };
      expectNoKeys(payloads, DOCTOR_ONLY_KEYS, 'patient app');
      expectNoText(payloads, [SECRET.rationale, SECRET.oneLine, SECRET.diagnosis], 'patient app');
    });

    it('public prescription verification', async () => {
      const v = await verifyPrescription(ids.signedToken);
      expectNoKeys(v, DOCTOR_ONLY_KEYS, 'verify page');
      expectNoText(v, [SECRET.rationale, SECRET.oneLine, SECRET.diagnosis, SECRET.name, SECRET.phone, SECRET.village], 'verify page');
    });

    it('booth: toBoothSafe (Dev, D8) strips doctor-only data from a real case row', async () => {
      const row = await prisma.case.findFirstOrThrow({ where: { id: ids.cases[0] } });
      const safe = toBoothSafe(row);
      expect(Object.keys(safe)).not.toContain('considerations');
      expectNoText(safe, [SECRET.rationale], 'booth-safe case');
    });

    it('booth: nothing the booth said or showed, across the whole database, contains an AI consideration', async () => {
      // Every consideration rationale ever stored (doctor-only) vs every AI line the booth produced.
      const cases = await prisma.case.findMany({ where: { considerations: { not: Prisma.AnyNull } }, select: { considerations: true } });
      const rationales = cases
        .flatMap((c) => ((c.considerations as { items?: { rationale?: unknown }[] } | null)?.items ?? []))
        .map((i) => (typeof i.rationale === 'string' ? i.rationale.trim() : ''))
        .filter((r) => r.length >= 12);
      const said = await prisma.utterance.findMany({ where: { speaker: 'AI' }, select: { textOriginal: true, textEn: true } });
      const leaks = said.filter((u) => rationales.some((r) => `${u.textOriginal} ${u.textEn ?? ''}`.includes(r)));
      expect(leaks, `booth lines leaking a consideration: ${leaks.map((l) => l.textEn).join(' | ')}`).toEqual([]);
    });

    it('telephony: no call script in the database contains considerations (Abhinav, A6)', async () => {
      const calls = await prisma.callLog.findMany({ select: { id: true, script: true } });
      const bad = calls.filter((c) => JSON.stringify(c.script).includes('considerations') || JSON.stringify(c.script).includes(SECRET.rationale));
      expect(bad.map((c) => c.id)).toEqual([]);
    });
  });

  // ------------------------------------------------------------ R4

  describe('R4: nothing medical before the doctor signs', () => {
    it('an unsigned prescription is invisible to the patient app and the QR check', async () => {
      expect(await verifyPrescription(ids.draftToken)).toEqual({ found: false });
      const payloads = {
        history: await patientHistory(ids.patient),
        today: await patientToday(ids.patient),
        reminders: await patientReminderPlans(ids.patient),
      };
      expectNoText(payloads, [SECRET.draftDrug], 'patient app');
      expect(payloads.history.visits.filter((v) => v.prescription)).toHaveLength(1);
    });

    it('no RX_EXPLAIN call in the database points at an unsigned prescription, or predates signing', async () => {
      // Convention for Abhinav's A6: CallLog.relatedId = prescription id for RX_EXPLAIN calls.
      const calls = await prisma.callLog.findMany({ where: { type: 'RX_EXPLAIN' }, select: { id: true, relatedId: true, createdAt: true } });
      const rxIds = calls.map((c) => c.relatedId).filter((x): x is string => !!x);
      const rxs = new Map(
        (await prisma.prescription.findMany({ where: { id: { in: rxIds } }, select: { id: true, status: true, signedAt: true } })).map((r) => [r.id, r]),
      );
      const bad = calls.filter((c) => {
        const rx = c.relatedId ? rxs.get(c.relatedId) : undefined;
        return rx && (rx.status !== 'SIGNED' || !rx.signedAt || c.createdAt < rx.signedAt);
      });
      expect(bad, `calls before signing: ${bad.map((b) => b.id).join(', ')}`).toEqual([]);
    });

    it('print page (Abhinav, A5): 404 for every unsigned prescription, only booth/doctor for signed', async () => {
      const subject = async (rxId: string) => {
        const rx = await prisma.prescription.findUniqueOrThrow({
          where: { id: rxId },
          select: { status: true, signedAt: true, doctorId: true, case: { select: { assignedDoctorId: true, session: { select: { boothId: true } } } } },
        });
        return { status: rx.status, signedAt: rx.signedAt, doctorId: rx.doctorId, assignedDoctorId: rx.case.assignedDoctorId, boothId: rx.case.session.boothId };
      };
      const operator = { kind: 'staff', userId: 'u-op', role: 'OPERATOR', boothId: ids.booth } as const;
      const doctor = { kind: 'staff', userId: 'u-dr', role: 'DOCTOR', doctorId: ids.doctor } as const;
      const otherBooth = { kind: 'staff', userId: 'u-op2', role: 'OPERATOR', boothId: 'some-other-booth' } as const;
      const gov = { kind: 'staff', userId: 'u-gov', role: 'GOV_ADMIN' } as const;
      const patient = { kind: 'patient', patientId: ids.patient } as const;

      const draft = await subject(ids.draftRx);
      for (const s of [operator, doctor, gov, patient]) expect(printAccess(draft, s)).toBe(404); // R4
      const signed = await subject(ids.signedRx);
      expect(printAccess(signed, operator)).toBe(200);
      expect(printAccess(signed, doctor)).toBe(200);
      expect(printAccess(signed, otherBooth)).toBe(403);
      expect(printAccess(signed, gov)).toBe(403);
      expect(printAccess(signed, patient)).toBe(403);
      expect(printAccess(signed, null)).toBe(401);

      // Whole database: every unsigned prescription is unprintable.
      const unsigned = await prisma.prescription.findMany({ where: { OR: [{ status: { not: 'SIGNED' } }, { signedAt: null }] }, select: { id: true } });
      for (const u of unsigned) expect(printAccess(await subject(u.id), operator)).toBe(404);
    });
  });

  // ------------------------------------------------------------ R13

  describe('R13: government views are anonymised and aggregated', () => {
    it('doctors, booths, metrics, radar and alerts contain no patient identifiers', async () => {
      const alerts = await prisma.radarAlert.findMany({ where: { id: ids.alert } }); // same query shape as /api/gov/alerts
      const payloads = {
        doctors: await doctorRows(),
        booths: await boothRows(),
        metrics: await govMetrics(),
        radar: await radarCells({ district: `${T}-district` }),
        alerts,
      };
      expectNoKeys(payloads, PATIENT_ID_KEYS, 'gov payloads');
      expectNoText(payloads, [SECRET.name, SECRET.phone, SECRET.village], 'gov payloads');
    });

    it('radar suppresses every cell below k_min', async () => {
      const { cells, kMin } = await radarCells({ district: `${T}-district` });
      expect(cells.every((c) => c.count >= kMin)).toBe(true);
      expect(cells.map((c) => c.cluster)).toEqual(['FEVER_RASH']); // COUGH (k_min - 1) hidden
      // Across the whole database too, not just the test district.
      const all = await radarCells({ windowDays: 30 });
      expect(all.cells.every((c) => c.count >= all.kMin)).toBe(true);
    });

    it('radar events have no patient link at all', async () => {
      const cols = await prisma.$queryRaw<{ column_name: string }[]>`
        SELECT column_name FROM information_schema.columns WHERE table_name = 'RadarEvent'`;
      expect(cols.map((c) => c.column_name)).not.toContain('patientId');
    });
  });
});

if (!dbUp) {
  describe('hard rules (DB)', () => {
    it.skip('skipped: Postgres not reachable (run `pnpm db:up`)', () => {});
  });
}
