// apps/web/app/patient/page.tsx: OWNER Garvit. "Today" (spec §6.7): listen, next dose, then the day in
// morning / afternoon / night groups with "I took it". A danger-sign strip is always visible (R7).
import Link from 'next/link';
import { BellRing, ClipboardList, Phone } from 'lucide-react';
import { patientHistory, patientToday } from '@nuskha/domain';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ReadAloud } from '@/components/patient/ReadAloud';
import { TakenButton } from '@/components/patient/TakenButton';
import { Afternoon, Morning, Night } from '@/components/shared/pictograms';
import { EmptyState } from '@/components/shared/states';
import { StatusPill, type Tone } from '@/components/shared/status';
import { fmtDate, fmtHHMM, patientPage } from '@/lib/patient';

export const dynamic = 'force-dynamic';

const slotOf = (hhmm: string) => {
  const h = Number(hhmm.slice(0, 2));
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'night';
};

export default async function PatientTodayPage() {
  const { patientId, lang, t } = await patientPage();
  const [items, history] = await Promise.all([patientToday(patientId), patientHistory(patientId)]);
  const now = new Date();
  const next = items.find((i) => i.status !== 'TAKEN' && i.status !== 'MISSED' && i.dueAt.getTime() >= now.getTime() - 60 * 60_000) ?? null;
  const latestRx = history.visits.find((v) => v.prescription);

  const spoken = items.length
    ? [t('patient.today.summary', { n: items.length }), ...items.map((i) => t('patient.today.item', { time: fmtHHMM(i.time, lang), medicines: i.medicines })), t('patient.today.dangerStrip')].join(' ')
    : `${t('patient.today.summaryNone')} ${t('patient.today.dangerStrip')}`;

  const status = (s: string): { text: string; tone: Tone } =>
    s === 'TAKEN'
      ? { text: t('patient.today.taken'), tone: 'success' }
      : s === 'MISSED'
        ? { text: t('patient.today.missed'), tone: 'emergency' }
        : s === 'CALLING'
          ? { text: t('patient.today.calling'), tone: 'info' }
          : { text: t('patient.today.due'), tone: 'neutral' };

  const groups = [
    { key: 'morning', label: t('patient.today.morning'), Icon: Morning },
    { key: 'afternoon', label: t('patient.today.afternoon'), Icon: Afternoon },
    { key: 'night', label: t('patient.today.night'), Icon: Night },
  ] as const;

  return (
    <>
      <h1 className="text-h1 font-semibold">{t('patient.today.title')}</h1>
      <ReadAloud text={spoken} lang={lang} label={t('patient.readAloud')} busyLabel={t('patient.reading')} />

      {next && (
        <Card className="border-2 border-primary">
          <CardContent className="flex flex-col gap-3 pt-5">
            <p className="text-small font-semibold text-link">{t('patient.today.nextDose')}</p>
            <p className="text-display font-semibold tabular-nums">
              <bdi dir="ltr">{fmtHHMM(next.time, lang)}</bdi>
            </p>
            <p lang="en" className="text-h3 font-semibold">
              <bdi dir="ltr">{next.medicines}</bdi>
            </p>
            <TakenButton reminderId={next.id} label={t('patient.today.markTaken')} errorLabel={t('patient.error')} />
          </CardContent>
        </Card>
      )}

      {items.length === 0 ? (
        latestRx?.prescription ? (
          <EmptyState
            icon={ClipboardList}
            title={t('patient.today.none')}
            body={t('patient.today.rxReady', { doctor: latestRx.doctor?.name ?? '', date: fmtDate(latestRx.date, lang), n: latestRx.prescription.items.length })}
            action={
              <>
                <Button asChild>
                  <Link href="/patient/history">{t('patient.today.viewRx')}</Link>
                </Button>
                <Button asChild variant="secondary">
                  <Link href="/patient/reminders">
                    <BellRing aria-hidden /> {t('patient.today.turnOnReminders')}
                  </Link>
                </Button>
              </>
            }
          />
        ) : (
          <EmptyState icon={ClipboardList} title={t('patient.today.none')} />
        )
      ) : (
        groups.map((g) => {
          const list = items.filter((i) => slotOf(i.time) === g.key);
          if (!list.length) return null;
          return (
            <section key={g.key} className="flex flex-col gap-2">
              <h2 className="flex items-center gap-2 text-h3 font-semibold">
                <g.Icon title={g.label} size={28} /> {g.label}
              </h2>
              <ul className="flex flex-col gap-2">
                {list.map((i) => {
                  const s = status(i.status);
                  return (
                    <li key={i.id}>
                      <Card>
                        <CardContent className="flex flex-col gap-3 pt-4">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="text-h3 font-semibold tabular-nums">
                                <bdi dir="ltr">{fmtHHMM(i.time, lang)}</bdi>
                              </div>
                              <div lang="en" className="text-title">
                                <bdi dir="ltr">{i.medicines}</bdi>
                              </div>
                            </div>
                            <StatusPill tone={s.tone} icon={i.status === 'CALLING' ? Phone : undefined}>
                              {s.text}
                            </StatusPill>
                          </div>
                          {i.status !== 'TAKEN' && i.status !== 'MISSED' && i.id !== next?.id && (
                            <TakenButton reminderId={i.id} label={t('patient.today.markTaken')} errorLabel={t('patient.error')} size="md" />
                          )}
                        </CardContent>
                      </Card>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}

      <a href="tel:108" className="flex items-center gap-3 rounded-lg border-2 border-emergency bg-emergency-bg p-4 text-emergency">
        <Phone aria-hidden className="size-6 shrink-0" />
        <span className="font-semibold">{t('patient.today.dangerStrip')}</span>
      </a>
    </>
  );
}
