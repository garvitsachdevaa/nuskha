// apps/web/app/booth/session/[id]/page.tsx: kiosk session (operator-authenticated).
import { notFound, redirect } from 'next/navigation';
import { prisma } from '@nuskha/db';
import { getSession } from '@/lib/auth';
import { KioskFlow } from './KioskFlow';

export const dynamic = 'force-dynamic';

export default async function BoothSessionPage({ params }: { params: Promise<{ id: string }> }) {
  const auth = await getSession('booth');
  if (!auth || auth.kind !== 'staff' || auth.role !== 'OPERATOR') {
    redirect('/login?next=/booth');
  }
  const { id } = await params;
  const session = await prisma.boothSession.findUnique({ where: { id }, include: { booth: { select: { name: true } } } });
  if (!session) notFound();
  if (session.boothId !== auth.boothId) notFound();
  return (
    <KioskFlow
      sessionId={session.id}
      initialState={session.state}
      initialLanguage={session.language ?? null}
      boothName={session.booth.name}
    />
  );
}
