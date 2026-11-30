// OWNER: Garvit. Book a visit: kind of doctor → health centre or home video → day → time → review.
// Creates an Appointment (no real scheduling logic for the demo).
import { Building2, CalendarCheck, Video } from 'lucide-react';
import { SPECIALTIES } from '@nuskha/contracts';
import { bookingSlots, upcomingAppointments } from '@nuskha/domain';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BookForm } from '@/components/patient/BookForm';
import { ReadAloud } from '@/components/patient/ReadAloud';
import { fmtDateShort, fmtTime } from '@/lib/fmt';
import { fmtDateTime, patientPage } from '@/lib/patient';

export const dynamic = 'force-dynamic';

export default async function PatientBookPage() {
  const { patientId, lang, t } = await patientPage();
  const [slots, upcoming] = [bookingSlots(), await upcomingAppointments(patientId)];

  return (
    <>
      <h1 className="text-h1 font-semibold">{t('patient.book.title')}</h1>
      <ReadAloud text={t('patient.book.summary')} lang={lang} label={t('patient.readAloud')} busyLabel={t('patient.reading')} />

      {upcoming.length > 0 && (
        <Card className="border-success-border">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarCheck aria-hidden className="size-5 text-success" /> {t('patient.book.upcoming')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2">
              {upcoming.map((a) => (
                <li key={a.id} className="flex items-start gap-2">
                  {a.mode === 'BOOTH' ? <Building2 aria-hidden className="mt-1 size-4 shrink-0" /> : <Video aria-hidden className="mt-1 size-4 shrink-0" />}
                  <span>
                    {t('patient.book.booked', { time: fmtDateTime(a.slotStart, lang) })} · {a.mode === 'BOOTH' ? (a.booth?.name ?? t('patient.book.booth')) : t('patient.book.video')} ·{' '}
                    {a.specialty === 'Not sure' ? t('patient.book.notSure') : <span lang="en">{a.specialty}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <BookForm
        specialties={[...SPECIALTIES]}
        slots={slots.map((s) => ({ iso: s.toISOString(), day: fmtDateShort(s, lang), time: fmtTime(s, lang) }))}
        labels={{
          specialty: t('patient.book.specialty'),
          notSure: t('patient.book.notSure'),
          where: t('patient.book.where'),
          booth: t('patient.book.booth'),
          video: t('patient.book.video'),
          when: t('patient.book.when'),
          confirm: t('patient.book.confirm'),
          error: t('patient.error'),
          reviewTitle: t('patient.book.reviewTitle'),
          cancel: t('patient.cancel'),
          booked: t('patient.book.booked', { time: '' }).replace(/\s*$/, ''),
        }}
      />
    </>
  );
}
