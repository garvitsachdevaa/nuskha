import { beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// In-memory fake of the Prisma calls routing.ts makes (no DB needed).
// ---------------------------------------------------------------------------
type Row = Record<string, any>;
const db = vi.hoisted(() => ({
  doctors: [] as Row[],
  patients: [] as Row[],
  cases: [] as Row[],
  grants: [] as Row[],
  audits: [] as Row[],
}));
const emits = vi.hoisted(() => [] as { room: string; event: string; payload: any }[]);

vi.hoisted(() => {
  const matches = (row: Row, where: Row = {}): boolean =>
    Object.entries(where).every(([k, cond]) => {
      const v = row[k];
      if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
        if ('not' in cond && v === cond.not) return false;
        if ('in' in cond && !cond.in.includes(v)) return false;
        if ('lt' in cond && !(v < cond.lt)) return false;
        return true;
      }
      if (cond === null) return v === null || v === undefined;
      return v === cond;
    });
  (globalThis as any).__fakePrisma = {
    doctor: {
      findMany: async ({ where, include }: Row) =>
        db.doctors
          .filter((d) => matches(d, where))
          .map((d) => ({
            ...d,
            ...(include?.cases
              ? { cases: db.cases.filter((c) => c.assignedDoctorId === d.id && matches(c, include.cases.where)) }
              : {}),
          })),
    },
    case: {
      findUniqueOrThrow: async ({ where }: Row) => {
        const c = db.cases.find((x) => x.id === where.id);
        if (!c) throw new Error('not found');
        return { ...c, patient: db.patients.find((p) => p.id === c.patientId) };
      },
      findMany: async ({ where }: Row) => db.cases.filter((c) => matches(c, where)).map((c) => ({ ...c })),
      update: async ({ where, data }: Row) => {
        const c = db.cases.find((x) => x.id === where.id)!;
        Object.assign(c, data);
        return c;
      },
    },
    accessGrant: { create: async ({ data }: Row) => (db.grants.push(data), data) },
    auditLog: { create: async ({ data }: Row) => (db.audits.push(data), data) },
  };
});

vi.mock('@nuskha/db', () => ({ prisma: (globalThis as any).__fakePrisma }));
vi.mock('@nuskha/providers', () => ({
  emitRealtime: async (room: string, event: string, payload: unknown) => {
    emits.push({ room, event, payload });
  },
}));

import { assignCase, pickDoctor, slaSweep, _resetSlaState } from './routing';

// Mirrors the seed: Rao = GP (te/en/hi), Mehta = Cardiology (hi/en, on call), Iyer = Ortho (unavailable).
function seed() {
  db.doctors = [
    { id: 'rao', specialties: ['General Medicine'], languages: ['te-IN', 'en-IN', 'hi-IN'], verified: true, available: true, onCall: false, maxQueue: 5 },
    { id: 'mehta', specialties: ['Cardiology'], languages: ['hi-IN', 'en-IN'], verified: true, available: true, onCall: true, maxQueue: 5 },
    { id: 'iyer', specialties: ['Orthopaedics'], languages: ['ta-IN', 'en-IN'], verified: true, available: false, onCall: false, maxQueue: 5 },
  ];
  db.patients = [{ id: 'p1', preferredLanguage: 'hi-IN' }];
  db.cases = [];
  db.grants = [];
  db.audits = [];
  emits.length = 0;
  _resetSlaState();
}

function addCase(id: string, specialtyRequired: string, urgency = 'ROUTINE') {
  db.cases.push({
    id, patientId: 'p1', specialtyRequired, urgency, status: 'SUBMITTED',
    assignedDoctorId: null, assignedAt: null, slaDueAt: null, openedAt: null,
  });
  return db.cases.at(-1)!;
}

const doctor = (id: string) => db.doctors.find((d) => d.id === id)!;

describe('assignCase', () => {
  beforeEach(seed);

  it('sends a cardiology case to Dr. Mehta, with an access grant and a case:new event', async () => {
    const c = addCase('c1', 'Cardiology');
    const r = await assignCase('c1');
    expect(r.doctorId).toBe('mehta');
    expect(c.status).toBe('ASSIGNED');
    expect(c.slaDueAt.getTime() - c.assignedAt.getTime()).toBe(15 * 60_000);
    expect(db.grants).toEqual([expect.objectContaining({ caseId: 'c1', doctorId: 'mehta', reason: 'assignment' })]);
    expect(emits).toContainEqual({ room: 'doctor:mehta', event: 'case:new', payload: { caseId: 'c1', urgency: 'ROUTINE' } });
  });

  it('falls back to the GP (Dr. Rao) when Dr. Mehta is unavailable', async () => {
    doctor('mehta').available = false;
    const c = addCase('c1', 'Cardiology');
    const r = await assignCase('c1');
    expect(r.doctorId).toBe('rao');
    expect(c.specialtyRequired).toBe('General Medicine');
  });

  it('falls back to the GP when the specialist queue is full', async () => {
    doctor('mehta').maxQueue = 1;
    db.cases.push({ id: 'busy', assignedDoctorId: 'mehta', status: 'IN_REVIEW' });
    addCase('c1', 'Cardiology');
    expect((await assignCase('c1')).doctorId).toBe('rao');
  });

  it('prefers a doctor who speaks the patient language, then the shorter queue', async () => {
    db.doctors.push({ id: 'gp2', specialties: ['General Medicine'], languages: ['ta-IN'], verified: true, available: true, onCall: false, maxQueue: 5 });
    db.cases.push({ id: 'busy', assignedDoctorId: 'rao', status: 'ASSIGNED' }); // Rao has a longer queue
    addCase('c1', 'General Medicine');
    expect((await assignCase('c1')).doctorId).toBe('rao'); // speaks hi-IN
  });

  it('assigns an EMERGENCY case even when every doctor is unavailable, with a 2-minute SLA', async () => {
    for (const d of db.doctors) d.available = false;
    const c = addCase('c1', 'General Medicine', 'EMERGENCY');
    const r = await assignCase('c1');
    expect(r.doctorId).toBe('mehta'); // on call
    expect(r.etaMinutes).toBe(2);
    expect(c.status).toBe('ASSIGNED');
    expect(c.slaDueAt.getTime() - c.assignedAt.getTime()).toBe(2 * 60_000);
  });

  it('leaves the case ROUTED when nobody can take it', async () => {
    for (const d of db.doctors) d.available = false;
    const c = addCase('c1', 'Cardiology');
    expect(await assignCase('c1')).toEqual({ doctorId: null, etaMinutes: 30 });
    expect(c.status).toBe('ROUTED');
  });

  it('never picks an unverified doctor', async () => {
    doctor('mehta').verified = false;
    doctor('rao').verified = false;
    addCase('c1', 'Cardiology');
    expect((await assignCase('c1')).doctorId).toBeNull();
  });
});

describe('slaSweep', () => {
  beforeEach(seed);

  it('reassigns a case whose SLA was breached without being opened, and audits it', async () => {
    const c = addCase('c1', 'Cardiology');
    await assignCase('c1');
    expect(c.assignedDoctorId).toBe('mehta');

    const later = new Date(c.slaDueAt.getTime() + 1_000);
    const r = await slaSweep(later);
    expect(r.reassigned).toEqual(['c1']);
    expect(c.assignedDoctorId).toBe('rao'); // Mehta excluded → GP fallback
    expect(c.status).toBe('ASSIGNED');
    expect(db.audits).toContainEqual(
      expect.objectContaining({ action: 'case.sla_reassign', entityId: 'c1', meta: expect.objectContaining({ fromDoctorId: 'mehta' }) }),
    );
  });

  it('does not reassign a case the doctor already opened', async () => {
    const c = addCase('c1', 'Cardiology');
    await assignCase('c1');
    c.openedAt = new Date();
    c.status = 'IN_REVIEW';
    const r = await slaSweep(new Date(c.slaDueAt.getTime() + 60_000));
    expect(r.reassigned).toEqual([]);
    expect(c.assignedDoctorId).toBe('mehta');
  });

  it('nudges the doctor once past 50% of the SLA', async () => {
    const c = addCase('c1', 'Cardiology');
    await assignCase('c1');
    emits.length = 0;
    const halfway = new Date(c.assignedAt.getTime() + 8 * 60_000);
    expect((await slaSweep(halfway)).nudged).toEqual(['c1']);
    expect((await slaSweep(halfway)).nudged).toEqual([]); // only once
    expect(emits).toEqual([{ room: 'doctor:mehta', event: 'case:sla_nudge', payload: { caseId: 'c1', minutesLeft: 7 } }]);
  });

  it('retries ROUTED cases once a doctor becomes available', async () => {
    for (const d of db.doctors) d.available = false;
    const c = addCase('c1', 'Cardiology');
    await assignCase('c1');
    expect(c.status).toBe('ROUTED');
    doctor('rao').available = true;
    expect((await slaSweep()).retried).toEqual(['c1']);
    expect(c.assignedDoctorId).toBe('rao');
  });

  it('on an EMERGENCY breach, reassigns and alerts every on-call doctor', async () => {
    db.doctors.push({ id: 'oncall2', specialties: ['General Medicine'], languages: ['hi-IN'], verified: true, available: false, onCall: true, maxQueue: 5 });
    const c = addCase('c1', 'General Medicine', 'EMERGENCY');
    await assignCase('c1');
    const first = c.assignedDoctorId;
    emits.length = 0;
    const r = await slaSweep(new Date(c.slaDueAt.getTime() + 1_000));
    expect(r.reassigned).toEqual(['c1']);
    expect(c.assignedDoctorId).not.toBe(first);
    const alerted = emits.filter((e) => e.event === 'case:new').map((e) => e.room);
    expect(alerted).toEqual(expect.arrayContaining(['doctor:mehta', 'doctor:oncall2']));
  });
});

describe('pickDoctor never leaves a case unassigned while a doctor is available', () => {
  const d = (id: string, specialties: string[], activeCount: number, maxQueue = 5) => ({ id, specialties, languages: ['hi-IN'], onCall: false, maxQueue, activeCount });
  const c = { urgency: 'ROUTINE' as const, specialtyRequired: 'General Medicine', patientLanguage: 'hi-IN' };

  it('the only general physician is full → still the general physician (right kind of doctor), over the limit', () => {
    expect(pickDoctor(c, [d('rao', ['General Medicine'], 5), d('sharma', ['Paediatrics'], 2), d('begum', ['Dermatology'], 1)])?.id).toBe('rao');
    expect(pickDoctor(c, [d('rao', ['General Medicine'], 7), d('kumar', ['General Medicine'], 6)])?.id).toBe('kumar');
  });
  it('no doctor of the right kind available → any available doctor with room, else the least busy', () => {
    expect(pickDoctor(c, [d('sharma', ['Paediatrics'], 2), d('begum', ['Dermatology'], 1)])?.id).toBe('begum');
    expect(pickDoctor(c, [d('sharma', ['Paediatrics'], 6), d('begum', ['Dermatology'], 5)])?.id).toBe('begum');
  });
  it('no doctor available at all → nobody (the routing job retries)', () => {
    expect(pickDoctor(c, [])).toBeUndefined();
  });
});
