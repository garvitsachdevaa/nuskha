// OWNER: Garvit. Patient app shell (spec §6.7): calm app bar with identity + language chip, 4 tabs,
// everything in the patient's language. Mobile-first; a centred column on desktop.
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Metadata, Viewport } from 'next';
import { langMeta } from '@nuskha/i18n/lang-meta';
import { PatientLanguage } from '@/components/patient/PatientLanguage';
import { PatientNav } from '@/components/patient/PatientNav';
import { Monogram } from '@/components/shared/Wordmark';
import { langAttrs } from '@/components/shared/text';
import { patientPage } from '@/lib/patient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Nuskha',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Nuskha', statusBarStyle: 'default' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
};
export const viewport: Viewport = { themeColor: '#127a80', width: 'device-width', initialScale: 1 };

export default async function PatientLayout({ children }: { children: ReactNode }) {
  const { lang, t } = await patientPage();
  const meta = langMeta(lang);
  const nav = [
    { href: '/patient', label: t('patient.nav.today'), icon: 'today' as const },
    { href: '/patient/history', label: t('patient.nav.prescriptions'), icon: 'rx' as const },
    { href: '/patient/book', label: t('patient.nav.book'), icon: 'book' as const },
    { href: '/patient/me', label: t('patient.nav.profile'), icon: 'me' as const },
  ];

  return (
    <div {...langAttrs(meta.patientUi ? lang : 'en-IN')} data-density="comfortable" className="flex min-h-dvh flex-1 flex-col bg-background text-[1.125rem]">
      <header className="sticky top-0 z-nav border-b border-border bg-card">
        <div className="mx-auto flex h-14 max-w-xl items-center gap-3 px-4">
          <Link href="/" aria-label="Nuskha home" className="flex min-w-0 flex-1 items-center gap-3">
            <Monogram size={30} />
            <div className="flex min-w-0 flex-1 flex-col leading-tight">
              <span lang="en" className="text-title font-semibold">
                Nuskha
              </span>
              <span className="truncate text-caption text-muted-foreground">{t('patient.govLine')}</span>
            </div>
          </Link>
          <PatientLanguage current={lang} title={t('patient.profile.language')} englishOnly={t('patient.shownInEnglish')} />
        </div>
        {!meta.patientUi && (
          <p lang="en" className="mx-auto max-w-xl px-4 pb-2 text-small text-secondary-foreground">
            {meta.endonym}: shown in English for now.
          </p>
        )}
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 pb-32 pt-5">{children}</main>
      <PatientNav items={nav} />
    </div>
  );
}
