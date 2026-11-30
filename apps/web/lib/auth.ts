// Server-side session (HTTP-only JWT cookie) + role checks for API routes.
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { SESSION_COOKIE, signSession, verifySession, type Session, type StaffRole } from './session';

export type { Session, StaffRole } from './session';

export async function createSession(s: Session) {
  const token = await signSession(s);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 12 * 60 * 60,
  });
}

/**
 * The logged-in user, or null. A login whose account no longer exists (e.g. the demo database was
 * reseeded, which gives every account and booth a new id) counts as logged out, so the user is sent
 * to log in again instead of hitting errors with stale ids. If the database can't be reached, the
 * token alone is trusted, as before.
 */
export async function getSession(): Promise<Session | null> {
  const session = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) return null;
  try {
    const exists =
      session.kind === 'staff'
        ? await prisma.user.findUnique({ where: { id: session.userId }, select: { id: true } })
        : await prisma.patient.findUnique({ where: { id: session.patientId }, select: { id: true } });
    return exists ? session : null;
  } catch {
    return session;
  }
}

export async function clearSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export type Role = StaffRole | 'PATIENT';

/**
 * Use at the top of every protected API route:
 *   const auth = await requireRole('DOCTOR');
 *   if (auth instanceof Response) return auth;
 *   auth.session ...
 * No session → 401. Wrong role → 403. No roles given → any logged-in user.
 */
/** For patient-only routes: the logged-in patient's id, or a 401/403 Response. */
export async function requirePatient(): Promise<{ patientId: string } | Response> {
  const auth = await requireRole('PATIENT');
  if (auth instanceof Response) return auth;
  if (auth.session.kind !== 'patient') return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
  return { patientId: auth.session.patientId };
}

export async function requireRole(...roles: Role[]): Promise<{ session: Session } | Response> {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'UNAUTHENTICATED' }, { status: 401 });
  if (roles.length === 0) return { session };
  const role: Role = session.kind === 'patient' ? 'PATIENT' : session.role;
  if (!roles.includes(role)) return NextResponse.json({ error: 'FORBIDDEN', role }, { status: 403 });
  return { session };
}
