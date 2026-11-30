// Public front door (spec §6.1): what the service is, how it works, where to sign in. No ops data here;
// key status and the role launcher live at /ops (staff or demo mode).
import Link from 'next/link';
import { Building2, ClipboardList, Mic, PhoneCall, ShieldCheck, Stethoscope } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DEPARTMENT_LINE, Wordmark } from '@/components/shared/Wordmark';
import { prisma } from '@nuskha/db';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const demo = process.env.DEMO_MODE !== 'false';
  const booths = await prisma.booth.findMany({ select: { id: true, name: true, district: true, status: true }, orderBy: { name: 'asc' }, take: 12 }).catch(() => []);
  const steps = [
    { Icon: Mic, title: 'Speak at the health centre', body: 'Tell the booth what is wrong, in your own language. A helper is there with you.' },
    { Icon: Stethoscope, title: 'A government doctor reviews', body: 'A registered doctor checks your details, can ask you questions, and signs a prescription.' },
    { Icon: PhoneCall, title: 'Medicines and calls in your language', body: 'Get a printed prescription and a phone call explaining it, then reminders.' },
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Wordmark subline="department" />
          <nav className="flex items-center gap-2">
            <Button asChild variant="ghost" className="hidden sm:inline-flex">
              <Link href="/login">Staff login</Link>
            </Button>
            <Button asChild>
              <Link href="/login?next=/patient">Patient login</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:items-center">
          <div className="flex flex-col gap-5">
            <p className="text-small font-semibold text-link">Free government teleconsultation</p>
            <h1 className="text-display font-semibold tracking-tight">See a government doctor from your village health centre, in your language.</h1>
            <p className="text-title text-secondary-foreground">
              Nuskha connects Ayushman Arogya Mandir booths to registered government doctors. Available in 23 Indian languages.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/login?next=/patient">Open my prescriptions</Link>
              </Button>
              <Button asChild size="lg" variant="secondary">
                <a href="#centres">Find a health centre</a>
              </Button>
            </div>
          </div>
          <ol className="flex flex-col gap-3">
            {steps.map((s, i) => (
              <li key={s.title} className="flex gap-4 rounded-lg border border-border bg-card p-5">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-link">
                  <s.Icon aria-hidden className="size-5" />
                </span>
                <div>
                  <p className="text-title font-semibold">
                    <span className="me-2 text-muted-foreground tabular-nums">{i + 1}.</span>
                    {s.title}
                  </p>
                  <p className="text-body text-secondary-foreground">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section id="centres" className="border-t border-border bg-card">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-10 sm:px-6">
            <h2 className="text-h2 font-semibold">Health centres in the pilot</h2>
            {booths.length === 0 ? (
              <p className="text-secondary-foreground">Health centre list unavailable right now.</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {booths.map((b) => (
                  <li key={b.id} className="flex items-start gap-3 rounded-lg border border-border p-4">
                    <Building2 aria-hidden className="mt-0.5 size-5 shrink-0 text-link" />
                    <span>
                      <span className="block font-semibold">{b.name}</span>
                      <span className="text-small text-secondary-foreground">{b.district}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-4 px-4 py-10 sm:px-6 md:grid-cols-2">
          <div className="flex gap-3 rounded-lg border border-border bg-card p-5">
            <ShieldCheck aria-hidden className="size-6 shrink-0 text-success" />
            <p className="text-body text-secondary-foreground">
              <b className="text-foreground">Your records stay yours.</b> Only the doctor treating you can see them, for a limited time, and you can remove access any time.
            </p>
          </div>
          <div className="flex gap-3 rounded-lg border border-border bg-card p-5">
            <ClipboardList aria-hidden className="size-6 shrink-0 text-ai" />
            <p className="text-body text-secondary-foreground">
              <b className="text-foreground">AI helps, doctors decide.</b> An automated assistant asks questions and makes calls, and always says it is automated. Only a doctor prescribes.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-small text-muted-foreground sm:px-6">
          <span>{DEPARTMENT_LINE}</span>
          <span className="flex gap-4">
            <Link href="/login" className="hover:text-foreground sm:hidden">
              Staff login
            </Link>
            {demo && (
              <Link href="/ops" className="hover:text-foreground">
                Demo launcher
              </Link>
            )}
          </span>
        </div>
      </footer>
    </div>
  );
}
