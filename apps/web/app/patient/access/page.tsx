// OWNER: Garvit. Who can see my records (R11): one row per doctor + visit, how long access lasts (relative),
// remove with confirmation, and answer doctors' requests.
import { ShieldCheck, UserRound } from 'lucide-react';
import { patientAccessList } from '@nuskha/domain';
import { Card, CardContent } from '@/components/ui/card';
import { AccessButton } from '@/components/patient/AccessButton';
import { ReadAloud } from '@/components/patient/ReadAloud';
import { EmptyState } from '@/components/shared/states';
import { fmtRel } from '@/lib/fmt';
import { fmtDate, fmtDateTime, patientPage } from '@/lib/patient';

export const dynamic = 'force-dynamic';

export default async function PatientAccessPage() {
  const { patientId, lang, t } = await patientPage();
  const { grants: all, requests } = await patientAccessList(patientId);
  const now = new Date();
  // One entry per doctor + visit (latest expiry); duplicates confused patients.
  const byKey = new Map<string, (typeof all)[number]>();
  for (const g of all) {
    const k = `${g.doctorName}|${g.visit.date.toISOString()}`;
    const prev = byKey.get(k);
    if (!prev || prev.expiresAt < g.expiresAt) byKey.set(k, g);
  }
  const grants = [...byKey.values()];

  const spoken = [
    grants.length ? t('patient.access.summary', { n: grants.length }) : t('patient.access.none'),
    ...grants.map((g) => `${g.doctorName}. ${t('patient.access.canSeeFor', { time: fmtRel(g.expiresAt, now, lang) })}`),
    ...(requests.length ? [t('patient.access.requests'), ...requests.map((r) => r.doctorName ?? '')] : []),
  ].join(' ');

  return (
    <>
      <h1 className="text-h1 font-semibold">{t('patient.access.title')}</h1>
      <ReadAloud text={spoken} lang={lang} label={t('patient.readAloud')} busyLabel={t('patient.reading')} />

      {requests.length > 0 && (
        <section className="flex flex-col gap-3 rounded-lg border-2 border-priority-border bg-priority-bg p-4">
          <h2 className="text-h3 font-semibold">{t('patient.access.requests')}</h2>
          {requests.map((r) => (
            <div key={r.callId} className="flex flex-col gap-2">
              <div className="font-semibold">{r.doctorName}</div>
              <div className="grid grid-cols-2 gap-2">
                <AccessButton url={`/api/patient/access/requests/${r.callId}`} body={{ accept: true }} label={t('patient.access.allow')} tone="primary" errorLabel={t('patient.error')} />
                <AccessButton url={`/api/patient/access/requests/${r.callId}`} body={{ accept: false }} label={t('patient.access.deny')} tone="plain" errorLabel={t('patient.error')} />
              </div>
            </div>
          ))}
        </section>
      )}

      {grants.length === 0 && <EmptyState icon={ShieldCheck} title={t('patient.access.none')} />}

      <ul className="flex flex-col gap-3">
        {grants.map((g) => (
          <li key={g.id}>
            <Card>
              <CardContent className="flex flex-col gap-3 pt-5">
                <div className="flex items-start gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-link">
                    <UserRound aria-hidden className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-h3 font-semibold">{g.doctorName}</div>
                    <div lang="en" className="text-small text-secondary-foreground">
                      {g.specialties.join(', ')}
                    </div>
                    <div className="text-small text-secondary-foreground">{t('patient.history.visit', { date: fmtDate(g.visit.date, lang) })}</div>
                  </div>
                </div>
                <p className="font-semibold">
                  {t('patient.access.canSeeFor', { time: fmtRel(g.expiresAt, now, lang) })}{' '}
                  <span className="text-small font-normal text-muted-foreground">({fmtDateTime(g.expiresAt, lang)})</span>
                </p>
                <AccessButton
                  url={`/api/patient/access/${g.id}/revoke`}
                  label={t('patient.access.revoke')}
                  tone="danger"
                  errorLabel={t('patient.error')}
                  doneLabel={t('patient.access.removed')}
                  confirm={{ title: t('patient.access.revokeTitle', { doctor: g.doctorName }), body: t('patient.access.revokeBody'), cancel: t('patient.cancel') }}
                />
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </>
  );
}
