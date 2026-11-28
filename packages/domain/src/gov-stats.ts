// Government dashboard data (doctors, booths, metrics). OWNER: Garvit.
// R13: aggregates only. These builders never select patient fields, so no patient identifier can leak.
import { prisma, type CaseStatus } from '@nuskha/db';
import { TEACHBACK_STEP_PREFIX } from '@nuskha/contracts';
import { DAY, MINUTE as MIN, startOfTodayIST } from './time';

export { startOfTodayIST }; // "today" on gov screens means the Indian day
export const ACTIVE_CASE_STATUSES: CaseStatus[] = ['ASSIGNED', 'IN_REVIEW', 'LIVE_CONSULT', 'RX_DRAFTED'];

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

/** IST calendar date "YYYY-MM-DD" of a moment. */
export function istDateKey(d: Date): string {
  return new Date(d.getTime() + 330 * MIN).toISOString().slice(0, 10);
}

/** Counts per IST day for the last `days` days (oldest first, zero-filled). */
export function countsByDay(dates: Date[], now: Date, days: number): { date: string; count: number }[] {
  const today = startOfTodayIST(now);
  const keys = Array.from({ length: days }, (_, i) => istDateKey(new Date(today.getTime() - (days - 1 - i) * DAY)));
  const counts = new Map(keys.map((k) => [k, 0]));
  for (const d of dates) {
    const k = istDateKey(d);
    if (counts.has(k)) counts.set(k, counts.get(k)! + 1);
  }
  return keys.map((date) => ({ date, count: counts.get(date)! }));
}

/**
 * Teach-back outcome of one RX_EXPLAIN call, from CallLog.responses (see CallResponse in contracts).
 * PASS if any teach-back step was CORRECT; FAIL if teach-back was attempted but never correct;
 * null if the call never reached teach-back (hung up, no answer).
 */
export function teachBackOutcome(responses: unknown): 'PASS' | 'FAIL' | null {
  if (!Array.isArray(responses)) return null;
  const tb = responses.filter(
    (r): r is { stepId: string; result: string } =>
      !!r && typeof r === 'object' &&
      typeof (r as { stepId?: unknown }).stepId === 'string' &&
      (r as { stepId: string }).stepId.startsWith(TEACHBACK_STEP_PREFIX) &&
      typeof (r as { result?: unknown }).result === 'string',
  );
  if (tb.length === 0) return null;
  return tb.some((r) => r.result.toUpperCase() === 'CORRECT') ? 'PASS' : 'FAIL';
}

const rate = (num: number, den: number) => (den ? Math.round((num / den) * 1000) / 10 : null); // % with 1 decimal

export type GovMetrics = {
  consultsToday: number;
  emergenciesToday: number;
  medianTimeToDoctorMinutes: number | null; // today: case submitted → doctor opened it
  slaBreachesToday: number;
  doctors: { verified: number; available: number; total: number };
  booths: { online: number; total: number };
  /** Last 7 days: explanation calls that reached teach-back, and how many patients restated it correctly. */
  teachBack: { calls: number; passed: number; ratePct: number | null };
  /** Last 7 days: due reminders answered "taken" vs missed. */
  reminders: { taken: number; missed: number; ratePct: number | null };
  /** Last 14 IST days, oldest first. */
  consultsPerDay: { date: string; count: number }[];
};

export async function govMetrics(now: Date = new Date()): Promise<GovMetrics> {
  const today = startOfTodayIST(now);
  const weekAgo = new Date(now.getTime() - 7 * DAY);
  const fortnight = new Date(today.getTime() - 13 * DAY);
  const [cases, recentCaseDates, doctors, booths, calls, reminders] = await Promise.all([
    prisma.case.findMany({
      where: { createdAt: { gte: today } },
      select: { urgency: true, createdAt: true, assignedAt: true, openedAt: true, slaDueAt: true },
    }),
    prisma.case.findMany({ where: { createdAt: { gte: fortnight } }, select: { createdAt: true } }),
    prisma.doctor.findMany({ select: { verified: true, available: true } }),
    prisma.booth.findMany({ select: { status: true } }),
    prisma.callLog.findMany({ where: { type: 'RX_EXPLAIN', createdAt: { gte: weekAgo } }, select: { responses: true } }),
    prisma.reminder.groupBy({
      by: ['status'],
      where: { dueAt: { gte: weekAgo, lte: now }, status: { in: ['TAKEN', 'MISSED'] } },
      _count: { _all: true },
    }),
  ]);
  const toDoctor = cases
    .map((c) => (c.openedAt ? (c.openedAt.getTime() - c.createdAt.getTime()) / MIN : null))
    .filter((m): m is number => m !== null);
  const outcomes = calls.map((c) => teachBackOutcome(c.responses)).filter((o) => o !== null);
  const passed = outcomes.filter((o) => o === 'PASS').length;
  const taken = reminders.find((r) => r.status === 'TAKEN')?._count._all ?? 0;
  const missed = reminders.find((r) => r.status === 'MISSED')?._count._all ?? 0;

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
    teachBack: { calls: outcomes.length, passed, ratePct: rate(passed, outcomes.length) },
    reminders: { taken, missed, ratePct: rate(taken, taken + missed) },
    consultsPerDay: countsByDay(recentCaseDates.map((c) => c.createdAt), now, 14),
  };
}
