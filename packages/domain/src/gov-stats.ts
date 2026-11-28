// Government dashboard data (doctors, booths, metrics). OWNER: Garvit.
// R13: aggregates only. These builders never select patient fields, so no patient identifier can leak.
import { prisma, type CaseStatus } from '@nuskha/db';

export const ACTIVE_CASE_STATUSES: CaseStatus[] = ['ASSIGNED', 'IN_REVIEW', 'LIVE_CONSULT', 'RX_DRAFTED'];
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const IST_OFFSET = 330 * MIN; // India Standard Time, UTC+05:30

/** Midnight today in India (IST), as a UTC Date. "Today" on gov screens means the Indian day. */
export function startOfTodayIST(now: Date = new Date()): Date {
  const ist = new Date(now.getTime() + IST_OFFSET);
  const midnightIstAsUtc = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
  return new Date(midnightIstAsUtc - IST_OFFSET);
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const round1 = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);

type CaseTiming = { assignedAt: Date | null; openedAt: Date | null; slaDueAt: Date | null };

/** Opened after the SLA deadline, or still unopened past it. */
export function isSlaBreach(c: CaseTiming, now: Date = new Date()): boolean {
  if (!c.slaDueAt) return false;
  return (c.openedAt ?? now).getTime() > c.slaDueAt.getTime();
}

/** Minutes from assignment to the doctor opening the case. */
function responseMinutes(c: CaseTiming): number | null {
  return c.assignedAt && c.openedAt ? (c.openedAt.getTime() - c.assignedAt.getTime()) / MIN : null;
}

export type DoctorRow = {
  id: string;
  name: string;
  qualification: string;
  registrationNumber: string;
  council: string;
  specialties: string[];
  languages: string[];
  verified: boolean;
  available: boolean;
  onCall: boolean;
  maxQueue: number;
  queueSize: number;
  casesToday: number;
  medianResponseMinutes: number | null; // last 7 days
  slaBreaches: number; // last 7 days
};

export async function doctorRows(now: Date = new Date()): Promise<DoctorRow[]> {
  const today = startOfTodayIST(now);
  const weekAgo = new Date(now.getTime() - 7 * DAY);
  const doctors = await prisma.doctor.findMany({
    orderBy: [{ verified: 'asc' }, { name: 'asc' }], // unverified first: they need action
    select: {
      id: true, name: true, qualification: true, registrationNumber: true, council: true,
      specialties: true, languages: true, verified: true, available: true, onCall: true, maxQueue: true,
      cases: {
        where: { OR: [{ status: { in: ACTIVE_CASE_STATUSES } }, { assignedAt: { gte: weekAgo } }] },
        select: { status: true, assignedAt: true, openedAt: true, slaDueAt: true },
      },
    },
  });
  return doctors.map(({ cases, ...d }) => {
    const week = cases.filter((c) => c.assignedAt && c.assignedAt >= weekAgo);
    return {
      ...d,
      queueSize: cases.filter((c) => ACTIVE_CASE_STATUSES.includes(c.status)).length,
      casesToday: cases.filter((c) => c.assignedAt && c.assignedAt >= today).length,
      medianResponseMinutes: round1(median(week.map(responseMinutes).filter((m): m is number => m !== null))),
      slaBreaches: week.filter((c) => isSlaBreach(c, now)).length,
    };
  });
}

export type BoothRow = {
  id: string;
  name: string;
  siteType: string;
  state: string;
  district: string;
  block: string | null;
  lat: number;
  lng: number;
  status: string;
  sessionsToday: number;
  emergenciesToday: number;
  avgWaitMinutes: number | null; // today: case submitted → doctor opened it
};

export async function boothRows(now: Date = new Date()): Promise<BoothRow[]> {
  const today = startOfTodayIST(now);
  const booths = await prisma.booth.findMany({
    orderBy: { name: 'asc' },
    select: {
      id: true, name: true, siteType: true, state: true, district: true, block: true,
      lat: true, lng: true, status: true,
      sessions: {
        where: { startedAt: { gte: today } },
        select: { emergency: true, case: { select: { createdAt: true, openedAt: true } } },
      },
    },
  });
  return booths.map(({ sessions, ...b }) => {
    const waits = sessions
      .map((s) => (s.case?.openedAt ? (s.case.openedAt.getTime() - s.case.createdAt.getTime()) / MIN : null))
      .filter((m): m is number => m !== null);
    return {
      ...b,
      sessionsToday: sessions.length,
      emergenciesToday: sessions.filter((s) => s.emergency).length,
      avgWaitMinutes: waits.length ? round1(waits.reduce((a, x) => a + x, 0) / waits.length) : null,
    };
  });
}

export type GovMetrics = {
  consultsToday: number;
  emergenciesToday: number;
  medianTimeToDoctorMinutes: number | null; // today: case submitted → doctor opened it
  slaBreachesToday: number;
  doctors: { verified: number; available: number; total: number };
  booths: { online: number; total: number };
};

export async function govMetrics(now: Date = new Date()): Promise<GovMetrics> {
  const today = startOfTodayIST(now);
  const [cases, doctors, booths] = await Promise.all([
    prisma.case.findMany({
      where: { createdAt: { gte: today } },
      select: { urgency: true, createdAt: true, assignedAt: true, openedAt: true, slaDueAt: true },
    }),
    prisma.doctor.findMany({ select: { verified: true, available: true } }),
    prisma.booth.findMany({ select: { status: true } }),
  ]);
  const toDoctor = cases
    .map((c) => (c.openedAt ? (c.openedAt.getTime() - c.createdAt.getTime()) / MIN : null))
    .filter((m): m is number => m !== null);
  return {
    consultsToday: cases.length,
    emergenciesToday: cases.filter((c) => c.urgency === 'EMERGENCY').length,
    medianTimeToDoctorMinutes: round1(median(toDoctor)),
    slaBreachesToday: cases.filter((c) => isSlaBreach(c, now)).length,
    doctors: {
      verified: doctors.filter((d) => d.verified).length,
      available: doctors.filter((d) => d.verified && d.available).length,
      total: doctors.length,
    },
    booths: { online: booths.filter((b) => b.status === 'ONLINE').length, total: booths.length },
  };
}
