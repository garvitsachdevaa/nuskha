// apps/web/app/booth/page.tsx — OWNER: Dev
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { BoothHome } from './BoothHome';

export const dynamic = 'force-dynamic';

export default async function BoothPage() {
  const session = await getSession();
  if (!session || session.kind !== 'staff' || session.role !== 'OPERATOR') {
    redirect('/login?next=/booth');
  }
  if (!session.boothId) {
    return (
      <main className="mx-auto max-w-xl p-10">
        <h1 className="text-3xl font-bold">No booth linked to your account</h1>
        <p className="mt-4 text-neutral-600">
          Ask the admin to set <code>User.boothId</code> for your operator account.
        </p>
        <Link href="/" className="mt-6 inline-block text-blue-600 underline">← Home</Link>
      </main>
    );
  }
  return <BoothHome />;
}
