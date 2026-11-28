// OWNER: Garvit. Government app shell: sidebar filtered by role.
import type { ReactNode } from 'react';
import Link from 'next/link';
import { GovNav } from '@/components/gov/GovNav';
import { LogoutButton } from '@/components/LogoutButton';
import { GOV_NAV, requireGovPage } from '@/lib/gov';

export const dynamic = 'force-dynamic';

export default async function GovLayout({ children }: { children: ReactNode }) {
  const { role } = await requireGovPage('GOV_ADMIN', 'SURVEILLANCE_OFFICER');
  const items = GOV_NAV.filter((n) => n.roles.includes(role)).map(({ href, label }) => ({ href, label }));

  return (
    <div className="flex min-h-full flex-1 flex-col md:flex-row">
      <aside className="flex flex-col gap-4 border-b border-neutral-200 bg-neutral-50 p-4 md:w-56 md:border-b-0 md:border-r">
        <div>
          <Link href="/" className="text-xl font-bold">
            Nuskha
          </Link>
          <div className="text-xs text-neutral-500">
            Government · {role === 'GOV_ADMIN' ? 'Health admin' : 'Surveillance officer'}
          </div>
        </div>
        <GovNav items={items} />
        <LogoutButton className="self-start md:mt-auto" />
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-8">{children}</main>
    </div>
  );
}
