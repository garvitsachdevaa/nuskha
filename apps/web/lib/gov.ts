// Gov app page guards and navigation. GOV_ADMIN sees everything; SURVEILLANCE_OFFICER sees Radar + Alerts.
import { redirect } from 'next/navigation';
import { getSession, type StaffRole } from './auth';

export type GovRole = Extract<StaffRole, 'GOV_ADMIN' | 'SURVEILLANCE_OFFICER'>;

export const GOV_NAV: { href: string; label: string; roles: GovRole[] }[] = [
  { href: '/gov/doctors', label: 'Doctors', roles: ['GOV_ADMIN'] },
  { href: '/gov/booths', label: 'Booths', roles: ['GOV_ADMIN'] },
  { href: '/gov/radar', label: 'Disease Radar', roles: ['GOV_ADMIN', 'SURVEILLANCE_OFFICER'] },
  { href: '/gov/alerts', label: 'Alerts', roles: ['GOV_ADMIN', 'SURVEILLANCE_OFFICER'] },
  { href: '/gov/metrics', label: 'Metrics', roles: ['GOV_ADMIN'] },
];

/** Server-side guard for a gov page. Wrong role → their gov home; not logged in → /login. */
export async function requireGovPage(...roles: GovRole[]): Promise<{ role: GovRole; userId: string }> {
  const s = await getSession();
  if (!s || s.kind !== 'staff' || (s.role !== 'GOV_ADMIN' && s.role !== 'SURVEILLANCE_OFFICER')) {
    redirect('/login?next=/gov');
  }
  if (!roles.includes(s.role)) redirect(govHome(s.role));
  return { role: s.role, userId: s.userId };
}

export function govHome(role: GovRole): string {
  return role === 'GOV_ADMIN' ? '/gov/doctors' : '/gov/radar';
}
