'use client';
// End-of-visit screens, localised and spoken.
import { CheckCircle2, Printer } from 'lucide-react';
import { useBoothI18n } from './i18n-context';
import { useSpeakOnce } from './kiosk/KioskContext';

export function RxReadyScreen() {
  const { t } = useBoothI18n();
  useSpeakOnce(`${t('booth.rxReady.title')} ${t('booth.rxReady.body')}`);
  return (
    <div className="flex max-w-3xl flex-1 flex-col items-center justify-center gap-6 text-center">
      <div className="flex size-28 items-center justify-center rounded-full bg-success-bg">
        <Printer aria-hidden className="size-14 text-success" strokeWidth={1.5} />
      </div>
      <h1 className="text-prompt font-semibold">{t('booth.rxReady.title')}</h1>
      <p className="text-h2 text-secondary-foreground">{t('booth.rxReady.body')}</p>
    </div>
  );
}

export function EndScreen() {
  const { t } = useBoothI18n();
  useSpeakOnce(t('booth.ended'));
  return (
    <div className="flex max-w-3xl flex-1 flex-col items-center justify-center gap-6 text-center">
      <CheckCircle2 aria-hidden className="size-24 text-primary" strokeWidth={1.5} />
      <h1 className="text-prompt font-semibold">{t('booth.ended')}</h1>
    </div>
  );
}
