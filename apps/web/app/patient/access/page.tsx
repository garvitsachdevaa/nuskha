// OWNER: Garvit. Who can see my records (R11): revoke grants, answer doctors' access requests.
import { patientAccessList } from '@nuskha/domain';
import { AccessButton } from '@/components/patient/AccessButton';
import { ReadAloud } from '@/components/patient/ReadAloud';
import { fmtDate, fmtDateTime, patientPage } from '@/lib/patient';

export const dynamic = 'force-dynamic';

export default async function PatientAccessPage() {
  const { patientId, lang, t } = await patientPage();
  const { grants, requests } = await patientAccessList(patientId);

  const spoken = [
    grants.length ? t('patient.access.summary', { n: grants.length }) : t('patient.access.none'),
    ...grants.map((g) => `${g.doctorName}. ${t('patient.access.until', { time: fmtDateTime(g.expiresAt, lang) })}`),
    ...(requests.length ? [t('patient.access.requests'), ...requests.map((r) => r.doctorName ?? '')] : []),
  ].join(' ');

  return (
    <>
      <h1 className="text-3xl font-bold">{t('patient.access.title')}</h1>
      <ReadAloud text={spoken} lang={lang} label={t('patient.readAloud')} busyLabel={t('patient.reading')} />

      {requests.length > 0 && (
        <section className="flex flex-col gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
          <h2 className="text-xl font-bold">{t('patient.access.requests')}</h2>
          {requests.map((r) => (
            <div key={r.callId} className="flex flex-col gap-2">
              <div className="font-semibold">{r.doctorName}</div>
              <div className="flex flex-wrap gap-2">
                <AccessButton url={`/api/patient/access/requests/${r.callId}`} body={{ accept: true }}
                  label={t('patient.access.allow')} tone="primary" errorLabel={t('patient.error')} />
                <AccessButton url={`/api/patient/access/requests/${r.callId}`} body={{ accept: false }}
                  label={t('patient.access.deny')} tone="plain" errorLabel={t('patient.error')} />
              </div>
            </div>
          ))}
        </section>
      )}

      {grants.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-neutral-600">{t('patient.access.none')}</p>}

      <ul className="flex flex-col gap-3">
        {grants.map((g) => (
          <li key={g.id} className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm">
            <div>
              <div className="text-xl font-bold">👩‍⚕️ {g.doctorName}</div>
              <div className="text-base text-neutral-600">{g.specialties.join(', ')}</div>
              <div className="text-base text-neutral-600">
                {t('patient.history.visit', { date: fmtDate(g.visit.date, lang) })}
              </div>
              <div className="mt-1 font-semibold">{t('patient.access.until', { time: fmtDateTime(g.expiresAt, lang) })}</div>
            </div>
            <AccessButton url={`/api/patient/access/${g.id}/revoke`} label={t('patient.access.revoke')}
              tone="danger" errorLabel={t('patient.error')} />
          </li>
        ))}
      </ul>
    </>
  );
}
