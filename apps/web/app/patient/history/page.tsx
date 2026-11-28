// OWNER: Garvit. Visits, signed prescriptions (R4) and uploaded reports. Nothing doctor-only (R3).
import { patientHistory } from '@nuskha/domain';
import { ReadAloud } from '@/components/patient/ReadAloud';
import { fmtDate, patientPage } from '@/lib/patient';
import { audit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

/** "1-0-1" → 🌅 · 🌙 (morning, afternoon, night). Same convention as the printed prescription. */
function DoseIcons({ frequency }: { frequency: string }) {
  const slots = frequency.split('-').map((n) => Number(n) > 0);
  const icons = ['🌅', '☀️', '🌙'];
  return (
    <span aria-label={frequency} className="whitespace-nowrap text-2xl tracking-widest">
      {icons.map((icon, i) => (
        <span key={icon} className={slots[i] ? '' : 'opacity-20 grayscale'}>
          {icon}
        </span>
      ))}
    </span>
  );
}

export default async function PatientHistoryPage() {
  const { patientId, lang, t } = await patientPage();
  const { visits, reports } = await patientHistory(patientId);
  await audit({ kind: 'patient', patientId }, 'READ', 'PatientHistory', patientId);
  const food = (timing: string) =>
    timing === 'BEFORE_FOOD' ? `🍽️ ${t('patient.history.beforeFood')} · ` : timing === 'AFTER_FOOD' ? `🍽️ ${t('patient.history.afterFood')} · ` : '';

  const spoken = [
    t('patient.history.summary', { n: visits.length }),
    ...visits.slice(0, 1).flatMap((v) => [
      t('patient.history.visit', { date: fmtDate(v.date, lang) }),
      ...(v.prescription
        ? [
            ...v.prescription.items.map((i) => `${i.medicineGeneric}. ${i.instructions ?? ''}`),
            v.prescription.advice ?? '',
            v.prescription.followUpDays ? t('patient.history.followUp', { n: v.prescription.followUpDays }) : '',
          ]
        : [t('patient.history.waiting')]),
    ]),
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <h1 className="text-3xl font-bold">{t('patient.history.title')}</h1>
      <ReadAloud text={spoken} lang={lang} label={t('patient.readAloud')} busyLabel={t('patient.reading')} />

      {visits.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-neutral-600">{t('patient.history.none')}</p>}

      {visits.map((v) => (
        <article key={v.id} className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm">
          <header>
            <h2 className="text-xl font-bold">{t('patient.history.visit', { date: fmtDate(v.date, lang) })}</h2>
            <p className="text-base text-neutral-600">
              {v.booth}
              {v.doctor ? ` · ${v.doctor.name}` : ''}
            </p>
            {v.complaint && <p className="mt-1 text-base italic text-neutral-700">“{v.complaint}”</p>}
          </header>

          {!v.prescription ? (
            <p className="rounded-xl bg-amber-50 p-3 text-base text-amber-900">{t('patient.history.waiting')}</p>
          ) : (
            <>
              <section className="flex flex-col gap-2">
                <h3 className="text-base font-semibold uppercase text-neutral-500">{t('patient.history.medicines')}</h3>
                <ul className="flex flex-col gap-3">
                  {v.prescription.items.map((i) => (
                    <li key={i.id} className="rounded-xl border border-neutral-200 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div lang="en" className="text-xl font-bold">
                          {i.medicineGeneric}
                          {i.strength ? ` ${i.strength}` : ''}
                        </div>
                        <DoseIcons frequency={i.frequency} />
                      </div>
                      {i.instructions && <p className="mt-1">{i.instructions}</p>}
                      <p className="mt-1 text-base text-neutral-600">
                        {food(i.timing)}
                        {t('patient.history.days', { n: i.durationDays })}
                      </p>
                      {i.allowedAlternatives.length > 0 && (
                        <p className="mt-1 text-base text-neutral-600">
                          {t('patient.history.alternatives')}: <span lang="en">{i.allowedAlternatives.join(', ')}</span>
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
              {v.prescription.advice && (
                <section>
                  <h3 className="text-base font-semibold uppercase text-neutral-500">{t('patient.history.advice')}</h3>
                  <p>{v.prescription.advice}</p>
                </section>
              )}
              {v.prescription.dangerSigns.length > 0 && (
                <section className="rounded-xl border-2 border-red-300 bg-red-50 p-3">
                  <h3 className="font-bold text-red-800">⚠ {t('patient.history.dangerSigns')}</h3>
                  <ul className="ml-5 list-disc">
                    {v.prescription.dangerSigns.map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                </section>
              )}
              {v.prescription.followUpDays && (
                <p className="font-semibold">{t('patient.history.followUp', { n: v.prescription.followUpDays })}</p>
              )}
              <p className="text-sm text-neutral-500">
                {v.doctor?.name} · {v.doctor?.qualification} · Reg. {v.prescription.registrationNumber}
              </p>
            </>
          )}
        </article>
      ))}

      <section className="flex flex-col gap-2">
        <h2 className="text-2xl font-bold">{t('patient.history.reports')}</h2>
        {reports.length === 0 ? (
          <p className="text-neutral-600">{t('patient.history.noReports')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {reports.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl bg-white p-3 shadow-sm">
                <span>
                  📄 {r.docType} · {fmtDate(r.date, lang)}
                </span>
                <a href={r.fileUrl} target="_blank" rel="noreferrer" className="font-semibold text-teal-800 underline">
                  {t('patient.history.open')}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
