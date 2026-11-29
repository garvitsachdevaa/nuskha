// apps/web/app/patient/page.tsx — OWNER: Garvit. "Today": medicines due today, with "I took it".
import { patientToday } from '@nuskha/domain';
import { ReadAloud } from '@/components/patient/ReadAloud';
import { TakenButton } from '@/components/patient/TakenButton';
import { fmtHHMM, patientPage } from '@/lib/patient';

export const dynamic = 'force-dynamic';

// Reminder statuses written by the follow-up engine (Abhinav, A7): PENDING → CALLING → TAKEN | MISSED.
const STATUS_STYLE: Record<string, string> = {
  TAKEN: 'bg-green-100 text-green-800',
  MISSED: 'bg-red-100 text-red-800',
  PENDING: 'bg-amber-100 text-amber-900',
  CALLING: 'bg-sky-100 text-sky-900',
};
const STATUS_ICON: Record<string, string> = { CALLING: '📞 ' };

export default async function PatientTodayPage() {
  const { patientId, lang, t } = await patientPage();
  const items = await patientToday(patientId);

  const spoken = items.length
    ? [t('patient.today.summary', { n: items.length }), ...items.map((i) => t('patient.today.item', { time: fmtHHMM(i.time, lang), medicines: i.medicines }))].join(' ')
    : t('patient.today.summaryNone');

  const statusText = (s: string) =>
    s === 'TAKEN'
      ? t('patient.today.taken')
      : s === 'MISSED'
        ? t('patient.today.missed')
        : s === 'CALLING'
          ? t('patient.today.calling')
          : t('patient.today.due');

  return (
    <>
      <h1 className="text-3xl font-bold">{t('patient.today.title')}</h1>
      <ReadAloud text={spoken} lang={lang} label={t('patient.readAloud')} busyLabel={t('patient.reading')} />

      {items.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-neutral-600">{t('patient.today.none')}</p>}

      <ul className="flex flex-col gap-3">
        {items.map((i) => (
          <li key={i.id} className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-2xl font-bold">{fmtHHMM(i.time, lang)}</div>
                {/* Medicine names stay in English (convention). */}
                <div lang="en" className="text-xl">{i.medicines}</div>
              </div>
              <span className={`whitespace-nowrap rounded-full px-3 py-1 text-base ${STATUS_STYLE[i.status] ?? 'bg-neutral-100'}`}>
                {STATUS_ICON[i.status] ?? ''}
                {statusText(i.status)}
              </span>
            </div>
            {i.status !== 'TAKEN' && (
              <TakenButton reminderId={i.id} label={t('patient.today.markTaken')} errorLabel={t('patient.error')} />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
