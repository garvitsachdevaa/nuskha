// Ops / demo launcher: role entry points + key status. Not on the public front door (it names API keys).
// Visible in demo mode, or to any signed-in staff member.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, Building2, Landmark, Smartphone, Stethoscope, UserRound } from 'lucide-react';
import { SystemStatus } from '@/components/SystemStatus';
import { Wordmark } from '@/components/shared/Wordmark';
import { getSessions } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const ROLES = [
  { href: '/booth', title: 'Booth kiosk', desc: 'Voice intake at the health centre (operator)', Icon: Building2 },
  { href: '/doctor', title: 'Doctor console', desc: 'Queue, case review, prescriptions', Icon: Stethoscope },
  { href: '/gov', title: 'Public health', desc: 'Doctors, booths, disease radar', Icon: Landmark },
  { href: '/patient', title: 'Patient app', desc: 'Medicines, prescriptions, reminders', Icon: UserRound },
  { href: '/dev/phone/demo', title: 'Phone simulator', desc: "The patient's phone for demo calls", Icon: Smartphone, demoOnly: true },
];

export default async function OpsPage() {
  const demo = process.env.DEMO_MODE !== 'false';
  const staff = (await getSessions()).some((x) => x.kind === 'staff');
  if (!demo && !staff) notFound();
  const roles = ROLES.filter((r) => demo || !r.demoOnly);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-2">
        <Link href="/" aria-label="Nuskha home" className="w-fit">
          <Wordmark subline="Operations and demo launcher" />
        </Link>
        <p className="text-body text-secondary-foreground">Open any part of the service. Each one asks for the right login.</p>
      </header>
      <nav className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {roles.map((r) => (
          <Link key={r.href} href={r.href} className="group flex items-start gap-3 rounded-lg border border-border bg-card p-5 hover:border-ink-400">
            <r.Icon aria-hidden className="mt-0.5 size-6 shrink-0 text-link" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-title font-semibold">{r.title}</span>
              <span className="text-small text-secondary-foreground">{r.desc}</span>
            </span>
            <ArrowRight aria-hidden className="size-4 text-muted-foreground group-hover:text-foreground rtl:rotate-180" />
          </Link>
        ))}
      </nav>
      <SystemStatus />
    </main>
  );
}
