import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '@nuskha/db';
import { createSession } from '@/lib/auth';
import { homeFor, type Session } from '@/lib/session';

export const dynamic = 'force-dynamic';

const Body = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  /** The part of the service being logged into. Only that part's accounts may log in there. */
  area: z.enum(['booth', 'doctor', 'gov']).optional(),
});

// Staff login: email + password (bcrypt).
// With `area`, an account from another part (e.g. a booth operator on the doctor login) is refused
// and no session is created.
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  const { email, password, area } = parsed.data;

  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  // Same error for unknown email and wrong password.
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return NextResponse.json({ error: 'INVALID_CREDENTIALS' }, { status: 401 });
  }

  const session: Session = {
    kind: 'staff',
    userId: user.id,
    role: user.role,
    ...(user.doctorId ? { doctorId: user.doctorId } : {}),
    ...(user.boothId ? { boothId: user.boothId } : {}),
  };
  if (area && homeFor(session) !== `/${area}`) {
    return NextResponse.json({ error: 'WRONG_AREA', area }, { status: 403 });
  }
  await createSession(session);
  return NextResponse.json({ ok: true, role: user.role, name: user.name, home: homeFor(session) });
}
