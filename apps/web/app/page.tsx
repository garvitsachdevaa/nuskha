import Link from 'next/link';
import { SystemStatus } from '@/components/SystemStatus';

export const dynamic = 'force-dynamic';

const ROLES = [
  { href: '/booth', title: 'Booth', desc: 'Voice intake kiosk (operator)' },
  { href: '/doctor', title: 'Doctor', desc: 'Queue, case review, prescriptions' },
  { href: '/gov', title: 'Government', desc: 'Doctor registry, booths, disease radar' },
  { href: '/patient', title: 'Patient', desc: 'Medicines, history, reminders' },
  { href: '/dev/phone/demo', title: 'Phone simulator', desc: "Patient's phone for demo calls" },
];

export default function Home() {
  // Key status and the phone simulator are demo/ops tools; never shown on a production front door.
  const demo = process.env.DEMO_MODE !== 'false';
  const roles = demo ? ROLES : ROLES.filter((r) => !r.href.startsWith('/dev/'));
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 p-6 sm:p-10">
      <header>
        <h1 className="text-4xl font-bold">Nuskha</h1>
        <p className="mt-2 text-neutral-600">Voice-first, multilingual teleconsultation for rural India.</p>
      </header>

      <nav className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {roles.map((r) => (
          <Link
            key={r.href}
            href={r.href}
            className="rounded-xl border border-neutral-200 p-5 transition hover:border-neutral-400 hover:shadow-sm"
          >
            <div className="text-xl font-semibold">{r.title}</div>
            <div className="mt-1 text-sm text-neutral-600">{r.desc}</div>
          </Link>
        ))}
      </nav>

      {demo && <SystemStatus />}
    </main>
  );
}
