// OWNER: Garvit. Book a visit: specialty or "Not sure" → health centre or home video → a slot.
// Creates an Appointment (no real scheduling logic for the demo).
import { SPECIALTIES } from '@nuskha/contracts';
import { bookingSlots, upcomingAppointments } from '@nuskha/domain';
import { BookForm } from '@/components/patient/BookForm';
import { ReadAloud } from '@/components/patient/ReadAloud';
import { fmtDateTime, patientPage } from '@/lib/patient';

export const dynamic = 'force-dynamic';

export default async function PatientBookPage() {
  const { patientId, lang, t } = await patientPage();
  const [slots, upcoming] = [bookingSlots(), await upcomingAppointments(patientId)];

  return (
    <>
      <h1 className="text-3xl font-bold">{t('patient.book.title')}</h1>
      <ReadAloud text={t('patient.book.summary')} lang={lang} label={t('patient.readAloud')} busyLabel={t('patient.reading')} />

      {upcoming.length > 0 && (
        <section className="flex flex-col gap-2 rounded-2xl border-2 border-teal-200 bg-teal-50 p-4">
          <h2 className="text-xl font-bold">{t('patient.book.upcoming')}</h2>
          <ul className="flex flex-col gap-1">
            {upcoming.map((a) => (
              <li key={a.id}>
                ✅ {t('patient.book.booked', { time: fmtDateTime(a.slotStart, lang) })} ·{' '}
                {a.mode === 'BOOTH' ? `🏥 ${a.booth?.name ?? t('patient.book.booth')}` : `📱 ${t('patient.book.video')}`} ·{' '}
                {a.specialty === 'Not sure' ? t('patient.book.notSure') : a.specialty}
              </li>
            ))}
          </ul>
        </section>
      )}

      <BookForm
        specialties={[...SPECIALTIES]}
        slots={slots.map((s) => ({ iso: s.toISOString(), label: fmtDateTime(s, lang) }))}
        labels={{
          specialty: t('patient.book.specialty'),
          notSure: t('patient.book.notSure'),
          where: t('patient.book.where'),
          booth: t('patient.book.booth'),
          video: t('patient.book.video'),
          when: t('patient.book.when'),
          confirm: t('patient.book.confirm'),
          error: t('patient.error'),
        }}
      />
    </>
  );
}
