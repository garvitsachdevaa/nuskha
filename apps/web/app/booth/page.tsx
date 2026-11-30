// apps/web/app/booth/page.tsx: booth start screen (operator).
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { prisma } from '@nuskha/db';
import { Callout } from '@/components/shared/status';
import { Wordmark } from '@/components/shared/Wordmark';
import { getSession } from '@/lib/auth';
import { BoothHome } from './BoothHome';

export const dynamic = 'force-dynamic';

export default async function BoothPage() {
  const session = await getSession('booth');
  if (!session || session.kind !== 'staff' || session.role !== 'OPERATOR') {
    redirect('/login?next=/booth');
  }
  if (!session.boothId) {
    return (
      <main className="mx-auto flex max-w-xl flex-col gap-6 p-10">
        <Link href="/" aria-label="Nuskha home" className="w-fit">
          <Wordmark />
        </Link>
        <Callout tone="warning" title="No booth linked to this account">
          Ask the administrator to link your operator account to a booth (User.boothId).
        </Callout>
      </main>
    );
  }
  const booth = await prisma.booth.findUnique({ where: { id: session.boothId }, select: { name: true } });
  return <BoothHome boothName={booth?.name ?? 'Health booth'} />;
}
