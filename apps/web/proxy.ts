// Route protection (Next 16: `proxy.ts` replaces `middleware.ts`; Node.js runtime).
// Pages only: API routes protect themselves with requireRole().
// Always public: /, /login, /verify/*, /api/status, /api/config, /api/health.
import { NextResponse, type NextRequest } from 'next/server';
import { AREA_COOKIE, SESSION_COOKIE, areaOf, verifySession, type Area, type Session } from './lib/session';

// Each area has its own login cookie (see lib/session.ts), so a rule names the area(s) whose login counts.
type Rule = { prefix: string; areas: Area[]; allow: (s: Session) => boolean };

const staff = (...roles: string[]) => (s: Session) => s.kind === 'staff' && roles.includes(s.role);

const RULES: Rule[] = [
  { prefix: '/booth', areas: ['booth'], allow: staff('OPERATOR') },
  { prefix: '/doctor', areas: ['doctor'], allow: staff('DOCTOR') },
  { prefix: '/gov', areas: ['gov'], allow: staff('GOV_ADMIN', 'SURVEILLANCE_OFFICER') },
  { prefix: '/patient', areas: ['patient'], allow: (s) => s.kind === 'patient' },
  // Printed prescription (Abhinav, A5): booth operator or doctor.
  { prefix: '/rx', areas: ['booth', 'doctor'], allow: staff('OPERATOR', 'DOCTOR') },
];

const matches = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;

  // /dev/* (phone simulator, fast-forward) exists only in demo mode.
  if (matches(path, '/dev')) {
    if (process.env.DEMO_MODE === 'false') return new NextResponse('Not found', { status: 404 });
    return NextResponse.next();
  }

  const rule = RULES.find((r) => matches(path, r.prefix));
  if (!rule) return NextResponse.next();

  // This area's own login, or the old single cookie if it belongs to this area.
  for (const area of rule.areas) {
    const own = await verifySession(req.cookies.get(AREA_COOKIE[area])?.value);
    if (own && rule.allow(own)) return NextResponse.next();
  }
  const legacy = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (legacy && rule.areas.includes(areaOf(legacy)) && rule.allow(legacy)) return NextResponse.next();

  const login = new URL('/login', req.url);
  login.searchParams.set('next', path + req.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: [
    '/booth/:path*',
    '/doctor/:path*',
    '/gov/:path*',
    '/patient/:path*',
    '/rx/:path*',
    '/dev/:path*',
  ],
};
