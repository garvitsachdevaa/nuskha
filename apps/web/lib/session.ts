// JWT session token helpers. No next/headers import, so proxy.ts can use this too.
import { SignJWT, jwtVerify } from 'jose';

export const SESSION_COOKIE = 'nuskha_session';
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
