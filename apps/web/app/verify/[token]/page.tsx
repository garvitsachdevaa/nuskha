// apps/web/app/verify/[token]/page.tsx: OWNER Garvit. Public: the QR on the printed prescription (spec §6.8).
// For pharmacists: is it real and signed, does it match the person in front of me, what may I dispense.
import Link from 'next/link';
import type { Metadata } from 'next';
import { BadgeCheck, CircleX, Phone } from 'lucide-react';
import { verifyPrescription } from '@nuskha/domain';
import { DoseSchedule } from '@/components/shared/DoseSchedule';
import { frequencyWords } from '@/components/shared/dose';
import { Wordmark } from '@/components/shared/Wordmark';
import { fmtDate, fmtDateTime } from '@/lib/fmt';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Verify prescription · Nuskha', robots: { index: false, follow: false } };

/** Request-time check (kept out of render for purity lint). */
function isPast(d: Date) {
  return d.getTime() < Date.now();
}

export default async function VerifyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const rx = await verifyPrescription(token);
  const expired = rx.found && isPast(rx.validUntil);

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-14 max-w-xl items-center justify-between px-4">
          <Link href="/" aria-label="Nuskha home" className="w-fit">
            <Wordmark size="sm" subline="Prescription check" />
          </Link>
          <span className="text-small text-muted-foreground">Teleconsultation</span>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-col gap-5 px-4 py-6">
        {!rx.found ? (
          <section role="alert" className="flex flex-col gap-3 rounded-lg border-2 border-emergency bg-emergency-bg p-5">
            <h1 className="flex items-center gap-2 text-h2 font-semibold text-emergency">
              <CircleX aria-hidden className="size-7" /> Not found
            </h1>
            <p>This code does not match a signed prescription. Do not dispense.</p>
            <p className="flex items-center gap-2 text-small">
              <Phone aria-hidden className="size-4" /> Ask the patient to contact their health centre, or call the 104 health helpline.
            </p>
          </section>
        ) : (
          <>
            <section className={`flex flex-col gap-3 rounded-lg border-2 p-5 ${expired ? 'border-priority-border bg-priority-bg' : 'border-success-border bg-success-bg'}`}>
              <h1 className={`flex items-center gap-2 text-h2 font-semibold ${expired ? 'text-priority' : 'text-success'}`}>
                <BadgeCheck aria-hidden className="size-7" /> {expired ? 'Signed, course finished' : 'Valid, signed prescription'}
              </h1>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                <dt className="text-secondary-foreground">Patient</dt>
                <dd className="font-semibold">
                  <bdi dir="ltr">{rx.patient.initials}</bdi> · <bdi dir="ltr">{rx.patient.age}</bdi> y · {rx.patient.sex.toLowerCase()}
                </dd>
                <dt className="text-secondary-foreground">Prescription</dt>
                <dd className="font-mono font-semibold">{rx.rxNo}</dd>
                <dt className="text-secondary-foreground">Facility</dt>
                <dd>{rx.facility}</dd>
                <dt className="text-secondary-foreground">Doctor</dt>
                <dd className="font-semibold">{rx.doctorName}</dd>
                <dt className="text-secondary-foreground">Registration</dt>
                <dd>
                  <bdi dir="ltr">{rx.registrationNumber}</bdi> <span className="text-secondary-foreground">({rx.council})</span>
                </dd>
                <dt className="text-secondary-foreground">Signed</dt>
                <dd>{fmtDateTime(rx.signedAt)} IST</dd>
                <dt className="text-secondary-foreground">Course until</dt>
                <dd>{fmtDate(rx.validUntil)}</dd>
              </dl>
            </section>

            <section className="flex flex-col gap-3">
              <h2 className="text-h3 font-semibold">Medicines</h2>
              {rx.medicines.map((m, i) => (
                <article key={i} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-title font-semibold">
                      <bdi dir="ltr">
                        {m.medicineGeneric} {m.strength}
                      </bdi>
                    </p>
                    <span className="text-small text-secondary-foreground">
                      <bdi dir="ltr">{[m.medicineBrand, m.form, m.dose].filter(Boolean).join(' · ')}</bdi> · {m.durationDays} days
                    </span>
                  </div>
                  <DoseSchedule frequency={m.frequency} size="sm" />
                  <p className="text-small">{frequencyWords(m.frequency)}</p>
                  {m.allowedAlternatives.length > 0 && (
                    <p className="text-small text-secondary-foreground">
                      Doctor allows substitution with: <bdi dir="ltr">{m.allowedAlternatives.join(', ')}</bdi>
                    </p>
                  )}
                </article>
              ))}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
