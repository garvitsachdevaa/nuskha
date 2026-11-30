'use client';
// The kiosk frame (spec §6.2): 72px top bar (booth, step dots, language, timer), the screen, and a bottom
// bar (Back · Listen again · Operator) over a one-line English operator strip. Fixed chrome ≤ 168px of 800.
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, FileText, HeartPulse, ListChecks, Mic, ShieldCheck, UserRound, Volume2, Wrench } from 'lucide-react';
import { langMeta } from '@nuskha/i18n/lang-meta';
import { Button } from '@/components/ui/button';
import { Monogram } from '@/components/shared/Wordmark';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Stepper } from '@/components/shared/Stepper';
import { TranslationStatus } from '@/components/shared/translation';
import { useNow } from '@/components/shared/Countdown';
import { langAttrs } from '@/components/shared/text';
import { useBoothI18n } from '../i18n-context';
import { useKiosk } from './KioskContext';
import { OperatorDrawer, STATE_LABEL } from './OperatorDrawer';
import { IdleGuard } from './IdleGuard';

const STEP_OF: Record<string, number> = {
  CONSENT: 0,
  IDENTIFY: 1,
  CHIEF_COMPLAINT: 2,
  REDFLAG_CHECK: 2,
  ADAPTIVE_QUESTIONS: 2,
  VITALS: 3,
  REPORT_UPLOAD: 4,
  CONFIRMATION: 5,
};

export function KioskShell({ state, onEmergency, children }: { state: string; onEmergency: () => void; children: ReactNode }) {
  const k = useKiosk();
  const { t } = useBoothI18n();
  const [operatorOpen, setOperatorOpen] = useState(false);
  const [startedAt] = useState(() => Date.now());
  const now = useNow(1000);
  const meta = langMeta(k.lang);
  const step = STEP_OF[state];
  const secs = Math.max(0, Math.floor((now - startedAt) / 1000));
  const emergency = state === 'EMERGENCY';

  const steps = [
    { label: t('booth.steps.consent'), icon: <ShieldCheck className="size-4" /> },
    { label: t('booth.steps.details'), icon: <UserRound className="size-4" /> },
    { label: t('booth.steps.symptoms'), icon: <Mic className="size-4" /> },
    { label: t('booth.steps.vitals'), icon: <HeartPulse className="size-4" /> },
    { label: t('booth.steps.reports'), icon: <FileText className="size-4" /> },
    { label: t('booth.steps.check'), icon: <ListChecks className="size-4" /> },
  ];

  // Kiosk hygiene: no long-press menus or accidental text selection on the patient screen.
  useEffect(() => {
    const block = (e: Event) => e.preventDefault();
    window.addEventListener('contextmenu', block);
    return () => window.removeEventListener('contextmenu', block);
  }, []);

  return (
    <div data-density="kiosk" {...langAttrs(k.lang)} className="flex h-dvh flex-col bg-background select-none">
      <header className="flex h-[72px] shrink-0 items-center gap-4 border-b border-border bg-card px-6">
        {/* The logo goes to the home page, after a check: a patient's visit is in progress here. */}
        <ConfirmDialog
          trigger={
            <button type="button" aria-label="Nuskha home" className="flex min-w-0 items-center gap-3 rounded-md text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Monogram size={32} />
              <span lang="en" dir="ltr" className="truncate text-title font-semibold">
                {k.boothName}
              </span>
            </button>
          }
          title="Leave this visit?"
          body="This goes to the Nuskha home page and leaves this patient's visit unfinished."
          confirmLabel="Go to home page"
          onConfirm={() => window.location.assign(new URL('/', window.location.origin).toString())}
        />
        <div className="flex flex-1 flex-col items-center">
          {step !== undefined && (
            <>
              <Stepper variant="dots" current={step} steps={steps} srLabel={(i, n) => t('booth.stepOf', { n: i, total: n })} />
              <span className="mt-0.5 text-small text-secondary-foreground">{steps[step]!.label}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-4">
          <span {...langAttrs(k.lang)} className="rounded-full border border-input px-4 py-1.5 text-title font-medium">
            {meta.endonym}
          </span>
          <span lang="en" dir="ltr" className="w-14 text-end text-body tabular-nums text-muted-foreground" aria-label="Session time">
            {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}
          </span>
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center overflow-y-auto px-6 py-6">{children}</main>

      <footer className="shrink-0 border-t border-border bg-card">
        <div className="grid h-[68px] grid-cols-3 items-center gap-4 px-6">
          <div>
            {k.back && !emergency && (
              <Button variant="secondary" size="lg" onClick={k.back} className="min-w-36">
                <ArrowLeft aria-hidden className="rtl:rotate-180" />
                {t('booth.back')}
              </Button>
            )}
          </div>
          <div className="flex justify-center">
            <Button variant="secondary" size="lg" onClick={k.replay} disabled={!k.canReplay} className="min-w-52">
              <Volume2 aria-hidden />
              {t('booth.listenAgain')}
            </Button>
          </div>
          <div className="flex justify-end">
            <Button variant="ghost" size="lg" onClick={() => setOperatorOpen(true)} lang="en" dir="ltr">
              <Wrench aria-hidden />
              Operator
            </Button>
          </div>
        </div>
        <div
          lang="en"
          dir="ltr"
          className={`flex h-7 items-center gap-3 truncate px-6 text-small ${emergency ? 'bg-emergency text-white' : 'bg-muted text-secondary-foreground'}`}
        >
          <span className="font-semibold">{STATE_LABEL[state] ?? state}</span>
          {(k.operatorNote || k.voiceNote) && <span className="truncate">· {k.operatorNote ?? k.voiceNote}</span>}
          <span className="ms-auto">
            <TranslationStatus lang={k.lang} />
          </span>
        </div>
      </footer>

      <OperatorDrawer open={operatorOpen} onOpenChange={setOperatorOpen} state={state} onEmergency={onEmergency} />
      <IdleGuard state={state} onOpenOperator={() => setOperatorOpen(true)} />
    </div>
  );
}
