// JWT session token helpers. No next/headers import, so proxy.ts can use this too.
import { SignJWT, jwtVerify } from 'jose';

/** The old single login cookie (one login per browser). Still read as a fallback; cleared on next login. */
export const SESSION_COOKIE = 'nuskha_session';

/**
 * Each part of the service keeps its own login cookie, so one browser can be logged in to several at
 * once (e.g. the booth in one tab and a doctor in another, as in a demo): logging in as a doctor no
 * longer logs the booth out.
 */
export type Area = 'booth' | 'doctor' | 'gov' | 'patient';
export const AREAS: Area[] = ['booth', 'doctor', 'gov', 'patient'];
export const AREA_COOKIE: Record<Area, string> = {
  booth: 'nuskha_booth',
  doctor: 'nuskha_doctor',
  gov: 'nuskha_gov',
  patient: 'nuskha_patient',
};
const DEV_SECRET = 'dev-only-insecure-secret-change-me-000000';

let warned = false;
function secretKey() {
  const s = process.env.AUTH_SECRET;
  if (!s && !warned) {
    warned = true;
    console.warn(
      '[nuskha] AUTH_SECRET not set: using an insecure dev secret. Set it in .env for anything beyond local demos.',
    );
  }
  return new TextEncoder().encode(s || DEV_SECRET);
}

export type StaffRole = 'OPERATOR' | 'DOCTOR' | 'GOV_ADMIN' | 'SURVEILLANCE_OFFICER';
export type Session =
  | { kind: 'staff'; userId: string; role: StaffRole; doctorId?: string; boothId?: string }
  | { kind: 'patient'; patientId: string };

export async function signSession(s: Session): Promise<string> {
  return new SignJWT({ ...s }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('12h').sign(secretKey());
}

export async function verifySession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey());
    if (payload.kind === 'staff' || payload.kind === 'patient') return payload as unknown as Session;
    return null;
  } catch {
    return null;
  }
}

/** Where each kind of user lands after login. */
export function homeFor(s: Session): string {
  if (s.kind === 'patient') return '/patient';
  switch (s.role) {
    case 'OPERATOR':
      return '/booth';
    case 'DOCTOR':
      return '/doctor';
    default:
      return '/gov'; // GOV_ADMIN and SURVEILLANCE_OFFICER (G7/G8 add sub-pages)
  }
}

/** Which part of the service a login belongs to. */
export function areaOf(s: Session): Area {
  if (s.kind === 'patient') return 'patient';
  return s.role === 'OPERATOR' ? 'booth' : s.role === 'DOCTOR' ? 'doctor' : 'gov';
}

/** The part of the service each role works in. */
export const AREA_OF_ROLE: Record<StaffRole | 'PATIENT', Area> = {
  OPERATOR: 'booth',
  DOCTOR: 'doctor',
  GOV_ADMIN: 'gov',
  SURVEILLANCE_OFFICER: 'gov',
  PATIENT: 'patient',
};
