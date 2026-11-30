// Server-side sessions (HTTP-only JWT cookies, one per part of the service) + role checks for API routes.
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import {
  AREA_COOKIE,
  AREA_OF_ROLE,
  AREAS,
  SESSION_COOKIE,
  areaOf,
  signSession,
  verifySession,
  type Area,
  type Session,
  type StaffRole,
} from './session';

export type { Area, Session, StaffRole } from './session';

/** Log in: sets this account's area cookie only, so other areas in the same browser stay logged in. */
export async function createSession(s: Session) {
  const token = await signSession(s);
  const jar = await cookies();
  jar.set(AREA_COOKIE[areaOf(s)], token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 12 * 60 * 60,
  });
  if (jar.get(SESSION_COOKIE)) jar.delete(SESSION_COOKIE); // the old single cookie is replaced by per-area cookies
}

/**
 * A login whose account no longer exists (e.g. the demo database was reseeded, which gives every
 * account and booth a new id) counts as logged out. If the database can't be reached, the token
 * alone is trusted.
 */
async function stillExists(session: Session): Promise<boolean> {
  try {
    const exists =
      session.kind === 'staff'
        ? await prisma.user.findUnique({ where: { id: session.userId }, select: { id: true } })
        : await prisma.patient.findUnique({ where: { id: session.patientId }, select: { id: true } });
    return !!exists;
  } catch {
    return true;
  }
}

/** The login for one part of the service, or null. Falls back to the old single cookie if it matches. */
async function sessionIn(area: Area): Promise<Session | null> {
  const jar = await cookies();
  const own = await verifySession(jar.get(AREA_COOKIE[area])?.value);
  const legacy = own ? null : await verifySession(jar.get(SESSION_COOKIE)?.value);
  const session = own ?? (legacy && areaOf(legacy) === area ? legacy : null);
  return session && (await stillExists(session)) ? session : null;
}

/**
 * The logged-in user for a part of the service (booth, doctor, gov, patient), or null.
 * Without an area: the first login found (booth, doctor, gov, patient), for screens open to any login.
 */
export async function getSession(area?: Area): Promise<Session | null> {
  if (area) return sessionIn(area);
  for (const a of AREAS) {
    const s = await sessionIn(a);
    if (s) return s;
  }
  return null;
}

/** Every login in this browser (e.g. booth staff and a doctor at once). */
export async function getSessions(): Promise<Session[]> {
  const all = await Promise.all(AREAS.map((a) => sessionIn(a)));
  return all.filter((s): s is Session => s !== null);
}

/** Log out of one part of the service, or of all of them. */
export async function clearSession(area?: Area) {
  const jar = await cookies();
  for (const a of area ? [area] : AREAS) if (jar.get(AREA_COOKIE[a])) jar.delete(AREA_COOKIE[a]);
  if (jar.get(SESSION_COOKIE)) jar.delete(SESSION_COOKIE);
}

export type Role = StaffRole | 'PATIENT';

/** For patient-only routes: the logged-in patient's id, or a 401/403 Response. */
export async function requirePatient(): Promise<{ patientId: string } | Response> {
  const auth = await requireRole('PATIENT');
  if (auth instanceof Response) return auth;
  if (auth.session.kind !== 'patient') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  return { patientId: auth.session.patientId };
}

/**
 * Use at the top of every protected API route:
 *   const auth = await requireRole('DOCTOR');
 *   if (auth instanceof Response) return auth;
 *   auth.session ...
 * Reads the login of the area those roles work in (OPERATOR → booth, DOCTOR → doctor, …), so a doctor
 * logged in in another tab never takes over the booth's calls. No login there → 401. Wrong role → 403.
 * No roles given → any logged-in user.
 */
export async function requireRole(...roles: Role[]): Promise<{ session: Session } | Response> {
  if (roles.length === 0) {
    const any = await getSession();
    return any ? { session: any } : NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  }
  const areas = [...new Set(roles.map((r) => AREA_OF_ROLE[r]))];
  let wrongRole: Role | null = null;
  for (const a of areas) {
    const session = await sessionIn(a);
    if (!session) continue;
    const role: Role = session.kind === 'patient' ? 'PATIENT' : session.role;
    if (roles.includes(role)) return { session };
    wrongRole = role;
  }
  return wrongRole
    ? NextResponse.json({ error: 'FORBIDDEN', role: wrongRole }, { status: 403 })
    : NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
}
