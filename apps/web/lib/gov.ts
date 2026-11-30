// Gov app page guards and navigation. GOV_ADMIN sees everything; SURVEILLANCE_OFFICER sees Radar + Alerts.
import { redirect } from 'next/navigation';
import { getSession, type StaffRole } from './auth';

export type GovRole = Extract<StaffRole, 'GOV_ADMIN' | 'SURVEILLANCE_OFFICER'>;

export type GovNavItem = { href: string; label: string; icon: 'overview' | 'doctors' | 'booths' | 'radar' | 'alerts' | 'metrics'; roles: GovRole[] };

export const GOV_NAV_GROUPS: { title: string; items: GovNavItem[] }[] = [
  {
    title: 'Operations',
    items: [
      { href: '/gov/overview', label: 'Overview', icon: 'overview', roles: ['GOV_ADMIN'] },
      { href: '/gov/doctors', label: 'Doctors', icon: 'doctors', roles: ['GOV_ADMIN'] },
      { href: '/gov/booths', label: 'Booths', icon: 'booths', roles: ['GOV_ADMIN'] },
    ],
  },
  {
    title: 'Surveillance',
    items: [
      { href: '/gov/radar', label: 'Disease radar', icon: 'radar', roles: ['GOV_ADMIN', 'SURVEILLANCE_OFFICER'] },
      { href: '/gov/alerts', label: 'Signals', icon: 'alerts', roles: ['GOV_ADMIN', 'SURVEILLANCE_OFFICER'] },
    ],
  },
  {
    title: 'Reports',
    items: [{ href: '/gov/metrics', label: 'Metrics', icon: 'metrics', roles: ['GOV_ADMIN'] }],
  },
];

/** Flat list (kept for callers that just need hrefs). */
export const GOV_NAV = GOV_NAV_GROUPS.flatMap((g) => g.items);

export const ROLE_LABEL: Record<GovRole, string> = { GOV_ADMIN: 'Health administrator', SURVEILLANCE_OFFICER: 'Surveillance officer' };

/** Server-side guard for a gov page. Wrong role → their gov home; not logged in → /login. */
export async function requireGovPage(...roles: GovRole[]): Promise<{ role: GovRole; userId: string }> {
  const s = await getSession('gov');
  if (!s || s.kind !== 'staff' || (s.role !== 'GOV_ADMIN' && s.role !== 'SURVEILLANCE_OFFICER')) {
    redirect('/login?next=/gov');
  }
  if (!roles.includes(s.role)) redirect(govHome(s.role));
  return { role: s.role, userId: s.userId };
}

/** Admins land on the status overview; surveillance officers on the radar. */
export function govHome(role: GovRole): string {
  return role === 'GOV_ADMIN' ? '/gov/overview' : '/gov/radar';
}
