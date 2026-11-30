// Front door, kept simple for demos: one big button per part of the service. Each part asks for its own
// login. (The fuller ops launcher with key status stays at /ops.)
import Link from 'next/link';
import { ArrowRight, Building2, Landmark, Smartphone, Stethoscope, UserRound } from 'lucide-react';
import { Wordmark } from '@/components/shared/Wordmark';

export const dynamic = 'force-dynamic';

const PARTS = [
  { href: '/booth', title: 'Booth', desc: 'Health centre kiosk', Icon: Building2 },
  { href: '/doctor', title: 'Doctor', desc: 'Review cases and prescribe', Icon: Stethoscope },
  { href: '/gov', title: 'Government', desc: 'Health officials', Icon: Landmark },
  { href: '/patient', title: 'Patient app', desc: 'Prescriptions and reminders', Icon: UserRound },
  { href: '/dev/phone/demo', title: 'Phone', desc: 'Demo calls to the patient', Icon: Smartphone, demoOnly: true },
];

export default function Home() {
  const demo = process.env.DEMO_MODE !== 'false';
  const parts = PARTS.filter((p) => demo || !p.demoOnly);

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-8 px-4 py-12 sm:px-6">
        <header className="flex flex-col items-center gap-3 text-center">
          <Link href="/" aria-label="Nuskha home" className="w-fit">
            <Wordmark subline="department" />
          </Link>
          <p className="text-title text-secondary-foreground">Choose where to go.</p>
        </header>

        <nav aria-label="Parts of Nuskha" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {parts.map((p) => (
            <Link
              key={p.href}
              href={p.href}
              className="group flex min-h-24 items-center gap-4 rounded-xl border border-border bg-card p-5 transition-colors hover:border-ink-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-link">
                <p.Icon aria-hidden className="size-7" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-h3 font-semibold">{p.title}</span>
                <span className="text-body text-secondary-foreground">{p.desc}</span>
              </span>
              <ArrowRight aria-hidden className="size-5 text-muted-foreground group-hover:text-foreground rtl:rotate-180" />
            </Link>
          ))}
        </nav>
      </main>
    </div>
  );
}
