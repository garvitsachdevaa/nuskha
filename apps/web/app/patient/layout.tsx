// OWNER: Garvit. Patient app shell: mobile-first, large text, bottom tabs, in the patient's language.
import type { ReactNode } from 'react';
import type { Metadata, Viewport } from 'next';
import { LogoutButton } from '@/components/LogoutButton';
import { LanguageSwitch } from '@/components/patient/LanguageSwitch';
import { PatientNav } from '@/components/patient/PatientNav';
import { patientPage } from '@/lib/patient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Nuskha',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Nuskha', statusBarStyle: 'default' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
};
export const viewport: Viewport = { themeColor: '#115e59', width: 'device-width', initialScale: 1 };

export default async function PatientLayout({ children }: { children: ReactNode }) {
  const { name, lang, t } = await patientPage();
  const nav = [
    { href: '/patient', label: t('patient.nav.today'), icon: '💊' },
    { href: '/patient/history', label: t('patient.nav.history'), icon: '📋' },
    { href: '/patient/reminders', label: t('patient.nav.reminders'), icon: '⏰' },
    { href: '/patient/access', label: t('patient.nav.access'), icon: '🔒' },
    { href: '/patient/book', label: t('patient.nav.book'), icon: '📅' },
  ];

  return (
    <div lang={lang} className="flex min-h-full flex-1 flex-col bg-neutral-50 text-lg">
      <header className="bg-teal-800 px-4 pb-4 pt-4 text-white">
        <div className="mx-auto flex max-w-xl flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-2xl font-bold">{t('patient.hello', { name })}</div>
            <LogoutButton className="whitespace-nowrap !text-white/80" />
          </div>
          <LanguageSwitch current={lang} label={t('patient.language')} />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 pb-28 pt-5">{children}</main>
      <PatientNav items={nav} />
    </div>
  );
}
