// OWNER: Garvit. Government console shell (spec §6.6): top bar + grouped nav filtered by role.
import type { ReactNode } from 'react';
import { prisma } from '@nuskha/db';
import { GovShell } from '@/components/gov/GovShell';
import { GOV_NAV_GROUPS, ROLE_LABEL, requireGovPage } from '@/lib/gov';

export const dynamic = 'force-dynamic';

export default async function GovLayout({ children }: { children: ReactNode }) {
  const { role, userId } = await requireGovPage('GOV_ADMIN', 'SURVEILLANCE_OFFICER');
  const [user, openSignals] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
    prisma.radarAlert.count({ where: { status: { in: ['NEW', 'UNDER_REVIEW'] } } }),
  ]);
  const groups = GOV_NAV_GROUPS.map((g) => ({
    title: g.title,
    items: g.items.filter((i) => i.roles.includes(role)).map(({ href, label, icon }) => ({ href, label, icon })),
  })).filter((g) => g.items.length > 0);

  return (
    <GovShell groups={groups} userName={user?.name ?? 'Officer'} roleLabel={ROLE_LABEL[role]} openSignals={openSignals} demo={process.env.DEMO_MODE !== 'false'}>
      {children}
    </GovShell>
  );
}
