// OWNER: Garvit. Doctor registry (GOV_ADMIN).
import { doctorRows } from '@nuskha/domain';
import { AddDoctorForm } from '@/components/gov/AddDoctorForm';
import { VerifyDoctorButton } from '@/components/gov/VerifyDoctorButton';
import { requireGovPage } from '@/lib/gov';

export const dynamic = 'force-dynamic';

const dash = (v: number | null) => (v === null ? '—' : String(v));

export default async function DoctorsPage() {
  await requireGovPage('GOV_ADMIN');
  const doctors = await doctorRows();
  const pending = doctors.filter((d) => !d.verified).length;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Doctors</h1>
          <p className="text-sm text-neutral-600">
            {doctors.length} registered · {pending} awaiting verification · response and SLA figures cover the last 7 days
          </p>
        </div>
      </header>

      <AddDoctorForm />

      <div className="overflow-x-auto rounded-xl border border-neutral-200">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-3 py-2">Doctor</th>
              <th className="px-3 py-2">Specialties</th>
              <th className="px-3 py-2">Languages</th>
              <th className="px-3 py-2">Verified</th>
              <th className="px-3 py-2">Available</th>
              <th className="px-3 py-2 text-right">Queue</th>
              <th className="px-3 py-2 text-right">Cases today</th>
              <th className="px-3 py-2 text-right">Median response (min)</th>
              <th className="px-3 py-2 text-right">SLA breaches</th>
            </tr>
          </thead>
          <tbody>
            {doctors.map((d) => (
              <tr key={d.id} className="border-t border-neutral-100 align-top">
                <td className="px-3 py-2">
                  <div className="font-medium">{d.name}</div>
                  <div className="text-xs text-neutral-500">{d.qualification}</div>
                  <div className="text-xs text-neutral-500">
                    {d.registrationNumber} · {d.council}
                  </div>
                </td>
                <td className="px-3 py-2">{d.specialties.join(', ')}</td>
                <td className="px-3 py-2">{d.languages.join(', ')}</td>
                <td className="px-3 py-2">
                  {d.verified ? (
                    <span className="whitespace-nowrap rounded-full bg-green-100 px-2 py-0.5 text-green-800">✓ Verified</span>
                  ) : (
                    <VerifyDoctorButton doctorId={d.id} name={d.name} />
                  )}
                </td>
                <td className="px-3 py-2">
                  <div className="whitespace-nowrap">{d.available ? 'Available' : 'Unavailable'}</div>
                  {d.onCall && (
                    <span className="whitespace-nowrap rounded bg-red-100 px-1 text-xs text-red-800">on call</span>
                  )}
                </td>
                <td className="px-3 py-2 text-right">
                  {d.queueSize} / {d.maxQueue}
                </td>
                <td className="px-3 py-2 text-right">{d.casesToday}</td>
                <td className="px-3 py-2 text-right">{dash(d.medianResponseMinutes)}</td>
                <td className={`px-3 py-2 text-right ${d.slaBreaches ? 'font-semibold text-red-700' : ''}`}>
                  {d.slaBreaches}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
