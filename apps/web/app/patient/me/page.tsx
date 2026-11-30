// OWNER: Garvit. Profile tab: reminder calls, who can see my records, language, log out.
import Link from 'next/link';
import { BellRing, ChevronRight, ShieldCheck } from 'lucide-react';
import { patientAccessList, patientReminderPlans } from '@nuskha/domain';
import { LogoutButton } from '@/components/LogoutButton';
import { Card } from '@/components/ui/card';
import { PatientLanguage } from '@/components/patient/PatientLanguage';
import { patientPage } from '@/lib/patient';

export const dynamic = 'force-dynamic';

export default async function PatientMePage() {
  const { patientId, name, lang, t } = await patientPage();
  const [plans, access] = await Promise.all([patientReminderPlans(patientId), patientAccessList(patientId)]);
  const remindersOn = plans.some((p) => p.active);

  const rows = [
    {
      href: '/patient/reminders',
      Icon: BellRing,
      title: t('patient.profile.reminders'),
      detail: plans.length ? (remindersOn ? t('patient.reminders.on') : t('patient.reminders.off')) : t('patient.reminders.none'),
    },
    {
      href: '/patient/access',
      Icon: ShieldCheck,
      title: t('patient.profile.access'),
      detail: access.grants.length ? t('patient.access.summary', { n: access.grants.length }) : t('patient.access.none'),
    },
  ];

  return (
    <>
      <h1 className="text-h1 font-semibold">{t('patient.profile.title')}</h1>
      <p lang="en" className="text-h3">
        {name}
      </p>
      <Card className="divide-y divide-border">
        {rows.map((r) => (
          <Link key={r.href} href={r.href} className="flex items-center gap-4 p-4 hover:bg-muted/60">
            <r.Icon aria-hidden className="size-6 shrink-0 text-link" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-semibold">{r.title}</span>
              <span className="text-small text-secondary-foreground">{r.detail}</span>
            </span>
            <ChevronRight aria-hidden className="size-5 text-muted-foreground rtl:rotate-180" />
          </Link>
        ))}
      </Card>
      <Card className="flex items-center justify-between gap-4 p-4">
        <span className="font-semibold">{t('patient.profile.language')}</span>
        <PatientLanguage current={lang} title={t('patient.profile.language')} englishOnly={t('patient.shownInEnglish')} />
      </Card>
      <LogoutButton label={t('patient.profile.logout')} className="self-start" area="patient" />
    </>
  );
}
