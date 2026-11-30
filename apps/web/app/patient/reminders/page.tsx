// OWNER: Garvit. Reminder calls: change call times, stop / start (FollowUpPlan.active).
import { patientReminderPlans } from '@nuskha/domain';
import { ReadAloud } from '@/components/patient/ReadAloud';
import { ReminderPlanCard } from '@/components/patient/ReminderPlanCard';
import { BellRing } from 'lucide-react';
import { EmptyState } from '@/components/shared/states';
import { fmtHHMM, patientPage } from '@/lib/patient';

export const dynamic = 'force-dynamic';

export default async function PatientRemindersPage() {
  const { patientId, lang, t } = await patientPage();
  const plans = await patientReminderPlans(patientId);

  const spoken = plans.length
    ? plans
        .map((p) =>
          p.active
            ? [t('patient.reminders.summaryOn'), ...p.slots.map((s) => t('patient.today.item', { time: fmtHHMM(s.time, lang), medicines: s.medicines }))].join(' ')
            : t('patient.reminders.summaryOff'),
        )
        .join(' ')
    : t('patient.reminders.none');

  const labels = {
    on: t('patient.reminders.on'),
    off: t('patient.reminders.off'),
    stop: t('patient.reminders.stop'),
    resume: t('patient.reminders.resume'),
    callTime: t('patient.reminders.callTime'),
    save: t('patient.reminders.save'),
    saved: t('patient.reminders.saved'),
    error: t('patient.error'),
    stopTitle: t('patient.reminders.stopTitle'),
    stopBody: t('patient.reminders.stopBody'),
    cancel: t('patient.cancel'),
  };

  return (
    <>
      <h1 className="text-h1 font-semibold">{t('patient.reminders.title')}</h1>
      <ReadAloud text={spoken} lang={lang} label={t('patient.readAloud')} busyLabel={t('patient.reading')} />
      {plans.length === 0 && <EmptyState icon={BellRing} title={t('patient.reminders.none')} />}
      {plans.map((p) => (
        <ReminderPlanCard
          key={p.id}
          planId={p.id}
          active={p.active}
          doctorName={p.doctorName}
          slots={p.slots.map((s) => ({ ...s, label: fmtHHMM(s.time, lang) }))}
          labels={labels}
        />
      ))}
    </>
  );
}
