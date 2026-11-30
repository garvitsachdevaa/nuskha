'use client';
// State-aware idle check (critic A7): never runs while the patient is legitimately waiting
// (doctor, emergency, printing). After 90 s idle: "Are you still there?" in their language (spoken).
// After 60 s more: an operator prompt. It never wipes the session on its own.
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useNow } from '@/components/shared/Countdown';
import { useBoothI18n } from '../i18n-context';
import { useKiosk } from './KioskContext';

const PAUSED = new Set(['CASE_SUBMITTED', 'WAITING_FOR_DOCTOR', 'LIVE_CONSULT', 'EMERGENCY', 'RX_READY', 'FOLLOWUP_OPT_IN', 'END']);
const WARN_MS = 90_000;
const OPERATOR_MS = 150_000;

export function IdleGuard({ state, onOpenOperator }: { state: string; onOpenOperator: () => void }) {
  const { t } = useBoothI18n();
  const { speak } = useKiosk();
  const [lastActive, setLastActive] = useState(() => Date.now());
  const now = useNow(5000);
  const spoken = useRef(false);
  const idle = PAUSED.has(state) ? 0 : now - lastActive;
  const stage: 'none' | 'patient' | 'operator' = idle >= OPERATOR_MS ? 'operator' : idle >= WARN_MS ? 'patient' : 'none';

  useEffect(() => {
    const bump = () => setLastActive(Date.now());
    window.addEventListener('pointerdown', bump);
    window.addEventListener('keydown', bump);
    return () => {
      window.removeEventListener('pointerdown', bump);
      window.removeEventListener('keydown', bump);
    };
  }, []);

  useEffect(() => {
    if (stage === 'patient' && !spoken.current) {
      spoken.current = true;
      void speak(t('booth.idle.title'));
    }
    if (stage === 'none') spoken.current = false;
  }, [stage, speak, t]);

  if (stage === 'none') return null;
  return (
    <div role="alertdialog" aria-modal="true" className="fixed inset-0 z-alert flex items-center justify-center bg-ink-900/50 p-6">
      <div className="flex w-full max-w-xl flex-col items-center gap-6 rounded-xl bg-card p-8 text-center shadow-e3">
        <h2 className="text-prompt font-semibold">{t('booth.idle.title')}</h2>
        <Button size="kiosk" className="w-full" onClick={() => setLastActive(Date.now())}>
          {t('booth.idle.stay')}
        </Button>
        {stage === 'operator' && (
          <div lang="en" dir="ltr" className="flex w-full flex-col gap-2 border-t border-border pt-4">
            <p className="text-body text-secondary-foreground">Operator: the patient may have left. Nothing is cleared until you choose.</p>
            <Button
              variant="secondary"
              size="lg"
              onClick={() => {
                setLastActive(Date.now());
                onOpenOperator();
              }}
            >
              Open operator controls
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
