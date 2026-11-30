'use client';
// Small kiosk building blocks: prompt header, read-back card (R6), numeric keypad, choice tile.
import type { ReactNode } from 'react';
import { Check, Delete, Pencil, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Stepper } from '@/components/shared/Stepper';
import { cn } from '@/lib/cn';
import { useBoothI18n } from '../i18n-context';
import { useKiosk } from './KioskContext';

/** Big patient-language prompt + small English line for the operator. */
export function Prompt({ text, english, className }: { text: string; english?: string; className?: string }) {
  const { lang } = useKiosk();
  return (
    <div className={cn('flex flex-col items-center gap-2 text-center', className)}>
      <h1 className="max-w-4xl text-balance text-prompt font-semibold">{text}</h1>
      {english && !lang.startsWith('en') && english !== text && (
        <p lang="en" dir="ltr" className="text-body text-muted-foreground">
          {english}
        </p>
      )}
    </div>
  );
}

/** R6 read-back: "We heard" + the value, replay, then two equal-size choices. */
export function ReadBackCard({
  heard,
  english,
  onYes,
  onChange,
  busy,
  progress,
  onReplay,
  changeSlot,
}: {
  heard: ReactNode;
  english?: string;
  onYes: () => void;
  onChange?: () => void;
  busy?: boolean;
  progress?: { current: number; total: number };
  onReplay?: () => void;
  /** Replaces the Change button (e.g. a VoiceOrb while re-recording). */
  changeSlot?: ReactNode;
}) {
  const { t } = useBoothI18n();
  return (
    <div className="flex w-full max-w-4xl flex-col items-center gap-6">
      {progress && progress.total > 1 && (
        <Stepper variant="dots" current={progress.current} steps={Array.from({ length: progress.total }, () => ({ label: '' }))} srLabel={(i, n) => `${i} / ${n}`} />
      )}
      <section className="w-full rounded-xl border-2 border-border bg-card p-6 text-center sm:p-8">
        <p className="text-title font-semibold text-muted-foreground">{t('booth.confirm.title')}</p>
        <p className="mt-2 text-balance text-h1 font-semibold">{heard}</p>
        {english && (
          <p lang="en" dir="ltr" className="mt-2 text-body text-muted-foreground">
            {english}
          </p>
        )}
        {onReplay && (
          <Button variant="ghost" size="lg" onClick={onReplay} className="mt-3">
            <Volume2 aria-hidden />
            {t('booth.listenAgain')}
          </Button>
        )}
      </section>
      <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2">
        <Button size="kiosk" onClick={onYes} disabled={busy}>
          <Check aria-hidden strokeWidth={3} />
          {t('booth.confirm.yes')}
        </Button>
        {changeSlot ?? (
          <Button size="kiosk" variant="secondary" onClick={onChange} disabled={busy || !onChange}>
            <Pencil aria-hidden />
            {t('booth.confirm.change')}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Numeric keypad: 72px keys, Latin digits. */
export function Keypad({
  onDigit,
  onBackspace,
  onConfirm,
  confirmDisabled,
  confirmLabel,
  decimal,
}: {
  onDigit: (d: string) => void;
  onBackspace: () => void;
  onConfirm?: () => void;
  confirmDisabled?: boolean;
  confirmLabel?: ReactNode;
  decimal?: boolean;
}) {
  const key = 'min-h-[72px] rounded-xl border border-input bg-card text-h1 font-semibold tabular-nums hover:bg-muted active:bg-ink-200 disabled:opacity-40';
  return (
    <div dir="ltr" className="grid w-full max-w-md grid-cols-3 gap-3">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
        <button key={d} type="button" className={key} onClick={() => onDigit(d)}>
          {d}
        </button>
      ))}
      {decimal ? (
        <button type="button" className={key} onClick={() => onDigit('.')}>
          .
        </button>
      ) : (
        <button type="button" className={key} onClick={onBackspace} aria-label="Delete">
          <Delete className="mx-auto size-8" aria-hidden />
        </button>
      )}
      <button type="button" className={key} onClick={() => onDigit('0')}>
        0
      </button>
      {decimal ? (
        <button type="button" className={key} onClick={onBackspace} aria-label="Delete">
          <Delete className="mx-auto size-8" aria-hidden />
        </button>
      ) : onConfirm ? (
        <button
          type="button"
          className={cn(key, 'border-primary bg-primary text-primary-foreground hover:bg-primary-hover')}
          onClick={onConfirm}
          disabled={confirmDisabled}
          aria-label="Confirm"
        >
          {confirmLabel ?? <Check className="mx-auto size-9" strokeWidth={3} aria-hidden />}
        </button>
      ) : (
        <span />
      )}
    </div>
  );
}

/** Large choice tile with a pictogram (sex, for whom, …). */
export function ChoiceTile({ selected, onClick, icon, label, english }: { selected?: boolean; onClick: () => void; icon?: ReactNode; label: ReactNode; english?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        'flex min-h-40 flex-col items-center justify-center gap-3 rounded-xl border-2 bg-card p-5 text-center hover:border-primary',
        selected ? 'border-primary bg-primary-subtle' : 'border-ink-300',
      )}
    >
      {icon}
      <span className="text-h2 font-semibold">{label}</span>
      {english && (
        <span lang="en" className="text-small text-muted-foreground">
          {english}
        </span>
      )}
    </button>
  );
}

/** Error line for the operator (English), never raw API text to the patient. */
export function OperatorError({ children }: { children: ReactNode }) {
  const { t } = useBoothI18n();
  return (
    <div role="alert" className="flex flex-col items-center gap-1 text-center">
      <p className="text-title text-emergency">{t('booth.error')}</p>
      <p lang="en" dir="ltr" className="text-small text-muted-foreground">
        {children}
      </p>
    </div>
  );
}
