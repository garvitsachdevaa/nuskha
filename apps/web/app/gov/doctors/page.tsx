// OWNER: Garvit. Doctor registry (GOV_ADMIN): verification queue first, then the roster.
import { doctorRows } from '@nuskha/domain';
import { langMeta } from '@nuskha/i18n/lang-meta';
import { AddDoctorForm } from '@/components/gov/AddDoctorForm';
import { DoctorsTable, type DoctorRowView } from '@/components/gov/DoctorsTable';
import { GovPageHeader } from '@/components/gov/GovShell';
import { VerifyDoctorButton } from '@/components/gov/VerifyDoctorButton';
import { Card, CardContent } from '@/components/ui/card';
import { requireGovPage } from '@/lib/gov';

export const dynamic = 'force-dynamic';

export default async function DoctorsPage() {
  await requireGovPage('GOV_ADMIN');
  const doctors = await doctorRows();
  const pending = doctors.filter((d) => !d.verified);
  const rows: DoctorRowView[] = doctors
    .filter((d) => d.verified)
    .map((d) => ({ ...d, languageNames: d.languages.map((l) => langMeta(l).englishName) }));

  return (
    <>
      <GovPageHeader
        title="Doctors"
        subtitle={`${doctors.length} registered · ${pending.length} awaiting verification · response figures cover the last 7 days`}
        actions={<AddDoctorForm />}
      />
      {pending.length > 0 && (
        <section className="mb-6 flex flex-col gap-3" aria-labelledby="pending-h">
          <h2 id="pending-h" className="text-title font-semibold">
            Awaiting verification <span className="text-secondary-foreground">({pending.length})</span>
          </h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {pending.map((d) => (
              <Card key={d.id}>
                <CardContent className="flex flex-col gap-3 pt-5">
                  <div>
                    <p className="font-semibold">{d.name}</p>
                    <p className="text-small text-secondary-foreground">{d.qualification}</p>
                    <p className="text-small text-secondary-foreground">
                      Reg. <bdi dir="ltr" className="font-mono">{d.registrationNumber}</bdi> · {d.council}
                    </p>
                  </div>
                  <p className="text-small">{d.specialties.join(', ')}</p>
                  <VerifyDoctorButton doctorId={d.id} name={d.name} registration={`${d.registrationNumber} · ${d.council}`} />
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}
      <DoctorsTable rows={rows} />
    </>
  );
}
