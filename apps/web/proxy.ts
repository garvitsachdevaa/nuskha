// Route protection (Next 16: `proxy.ts` replaces `middleware.ts`; Node.js runtime).
// Pages only: API routes protect themselves with requireRole().
// Always public: /, /login, /verify/*, /api/status, /api/config, /api/health.
import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, verifySession, type Session } from './lib/session';

type Rule = { prefix: string; allow: (s: Session) => boolean };

const staff = (...roles: string[]) => (s: Session) => s.kind === 'staff' && roles.includes(s.role);

const RULES: Rule[] = [
  { prefix: '/booth', allow: staff('OPERATOR') },
  { prefix: '/doctor', allow: staff('DOCTOR') },
  { prefix: '/gov', allow: staff('GOV_ADMIN', 'SURVEILLANCE_OFFICER') },
  { prefix: '/patient', allow: (s) => s.kind === 'patient' },
  // Printed prescription (Abhinav, A5): booth operator or doctor.
  { prefix: '/rx', allow: staff('OPERATOR', 'DOCTOR') },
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

  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (session && rule.allow(session)) return NextResponse.next();

  const login = new URL('/login', req.url);
  login.searchParams.set('next', path + req.nextUrl.search);
  if (session) login.searchParams.set('denied', '1'); // logged in, but wrong role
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
