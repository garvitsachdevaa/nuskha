// apps/web/app/verify/[token]/page.tsx — OWNER: Garvit. Public: the QR on the printed prescription.
// For pharmacists: is this prescription real and signed? Minimal data only — no diagnosis, no patient details.
import type { Metadata } from 'next';
import { verifyPrescription } from '@nuskha/domain';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Verify prescription · Nuskha',
  robots: { index: false, follow: false },
};

const fmt = (d: Date) =>
  d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export default async function VerifyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const rx = await verifyPrescription(token);

  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-5 p-5 sm:p-8">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="text-xl font-bold">Nuskha · Prescription check</div>
        <span className="text-sm text-neutral-500">Teleconsultation</span>
      </header>

      {!rx.found ? (
        <section role="alert" className="rounded-2xl border-2 border-red-300 bg-red-50 p-6">
          <h1 className="text-2xl font-bold text-red-800">✗ Not found / not signed</h1>
          <p className="mt-2 text-red-900">
            This code does not match a signed prescription. Do not dispense. Ask the patient to contact the health centre.
          </p>
        </section>
      ) : (
        <>
          <section className="rounded-2xl border-2 border-green-300 bg-green-50 p-6">
            <h1 className="text-2xl font-bold text-green-800">✓ Signed</h1>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-base">
              <dt className="text-neutral-600">Doctor</dt>
              <dd className="font-semibold">{rx.doctorName}</dd>
              <dt className="text-neutral-600">Registration no.</dt>
              <dd className="font-semibold">
                {rx.registrationNumber} <span className="font-normal text-neutral-600">({rx.council})</span>
              </dd>
              <dt className="text-neutral-600">Signed on</dt>
              <dd className="font-semibold">{fmt(rx.signedAt)}</dd>
            </dl>
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-lg font-bold">Medicines</h2>
            <div className="overflow-x-auto rounded-xl border border-neutral-200">
              <table className="w-full min-w-[320px] text-left text-sm">
                <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
                  <tr>
                    <th className="px-3 py-2">Medicine</th>
                    <th className="px-3 py-2">Dose</th>
                    <th className="px-3 py-2">Frequency</th>
                    <th className="px-3 py-2 text-right">Days</th>
                  </tr>
                </thead>
                <tbody>
                  {rx.medicines.map((m, i) => (
                    <tr key={i} className="border-t border-neutral-100 align-top">
                      <td className="px-3 py-2">
                        <div className="font-semibold">
                          {m.medicineGeneric} {m.strength}
                        </div>
                        <div className="text-xs text-neutral-500">
                          {[m.medicineBrand, m.form].filter(Boolean).join(' · ')}
                        </div>
                        {m.allowedAlternatives.length > 0 && (
                          <div className="text-xs text-neutral-600">Doctor allows: {m.allowedAlternatives.join(', ')}</div>
                        )}
                      </td>
                      <td className="px-3 py-2">{m.dose}</td>
                      <td className="px-3 py-2 font-mono">{m.frequency}</td>
                      <td className="px-3 py-2 text-right">{m.durationDays}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-neutral-500">Frequency is morning-afternoon-night (e.g. 1-0-1).</p>
          </section>
        </>
      )}
    </main>
  );
}
