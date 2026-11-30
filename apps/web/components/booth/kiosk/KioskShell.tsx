'use client';
// The kiosk frame (spec §6.2): 72px top bar (booth, step dots, language, timer), the screen, and a bottom
// bar (Back · Listen again · Operator) over a one-line English operator strip. Fixed chrome ≤ 168px of 800.
// While the AI voice is loading or speaking, the patient's buttons are locked (the screen is `inert`) and a
// live sound-wave with an "AI voice" tag (R14) replaces "Listen again". The Operator button always works,
// and nothing is ever locked on the emergency screen.
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, FileText, HeartPulse, ListChecks, Mic, ShieldCheck, Sparkles, UserRound, Volume2, Wrench } from 'lucide-react';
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
import { SoundWave } from './SoundWave';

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
  const locked = k.voiceBusy && !emergency;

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
      <header inert={locked} className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-card px-3 sm:h-[72px] sm:gap-4 sm:px-6">
        {/* The logo goes to the home page, after a check: a patient's visit is in progress here. */}
        <ConfirmDialog
          trigger={
            <button type="button" aria-label="Nuskha home" className="flex min-w-0 items-center gap-3 rounded-md text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Monogram size={32} />
              <span lang="en" dir="ltr" className="hidden truncate text-title font-semibold sm:inline">
                {k.boothName}
              </span>
            </button>
          }
          title="Leave this visit?"
          body="This goes to the Nuskha home page and leaves this patient's visit unfinished."
          confirmLabel="Go to home page"
          onConfirm={() => window.location.assign(new URL('/', window.location.origin).toString())}
        />
        <div className="flex min-w-0 flex-1 flex-col items-center">
          {step !== undefined && (
            <>
              <Stepper variant="dots" current={step} steps={steps} srLabel={(i, n) => t('booth.stepOf', { n: i, total: n })} />
              <span className="mt-0.5 hidden text-small text-secondary-foreground sm:inline">{steps[step]!.label}</span>
            </>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-4">
          <span {...langAttrs(k.lang)} className="rounded-full border border-input px-3 py-1 text-body font-medium sm:px-4 sm:py-1.5 sm:text-title">
            {meta.endonym}
          </span>
          <span lang="en" dir="ltr" className="hidden w-14 text-end text-body tabular-nums text-muted-foreground sm:inline" aria-label="Session time">
            {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}
          </span>
        </div>
      </header>

      <main
        inert={locked}
        aria-busy={locked || undefined}
        className={`flex flex-1 flex-col items-center overflow-y-auto px-4 py-4 transition-opacity sm:px-6 sm:py-6 ${locked ? '[&_button]:opacity-50 [&_input]:opacity-50' : ''}`}
      >
        {children}
      </main>

      <footer className="shrink-0 border-t border-border bg-card">
        <div className="grid h-[68px] grid-cols-[1fr_auto_1fr] items-center gap-2 px-2 sm:grid-cols-3 sm:gap-4 sm:px-6">
          <div>
            {k.back && !emergency && (
              <Button variant="secondary" size="lg" onClick={k.back} disabled={locked} className="px-3 text-body sm:min-w-36 sm:px-5 sm:text-title">
                <ArrowLeft aria-hidden className="rtl:rotate-180" />
                {t('booth.back')}
              </Button>
            )}
          </div>
          <div className="flex justify-center">
            {locked ? (
              <div role="status" aria-live="polite" className="flex min-h-12 items-center gap-2 rounded-full border border-ai-border bg-ai-bg px-3 sm:min-w-52 sm:gap-3 sm:px-4">
                <SoundWave bars={14} active={k.speaking} className="h-7" barClassName="bg-ai" />
                <span className="sr-only">{t('booth.talk.speaking')}</span>
                <span className="inline-flex items-center gap-1 text-small font-medium text-ai">
                  <Sparkles aria-hidden className="size-3.5" />
                  {t('booth.talk.aiVoice')}
                </span>
              </div>
            ) : (
              <Button variant="secondary" size="lg" onClick={k.replay} disabled={!k.canReplay} className="px-3 text-body sm:min-w-52 sm:px-5 sm:text-title">
                <Volume2 aria-hidden />
                {t('booth.listenAgain')}
              </Button>
            )}
          </div>
          <div className="flex justify-end">
            <Button variant="ghost" size="lg" onClick={() => setOperatorOpen(true)} lang="en" dir="ltr" aria-label="Operator" className="px-3 sm:px-5">
              <Wrench aria-hidden />
              <span className="hidden sm:inline">Operator</span>
            </Button>
          </div>
        </div>
        <div
          lang="en"
          dir="ltr"
          className={`flex h-7 items-center gap-3 truncate px-3 text-small sm:px-6 ${emergency ? 'bg-emergency text-white' : 'bg-muted text-secondary-foreground'}`}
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
