'use client';
import { useState } from 'react';
import { postEmergency, postPatientLeft } from './api';
import { useBoothText } from './i18n-context';
import { BigButton } from './ui';

const DEMO_PIN = '1234';

export function OperatorPanel({
  sessionId,
  onEmergency,
  onPatientLeft,
  onRestart,
}: {
  sessionId: string;
  onEmergency: () => void;
  onPatientLeft: () => void;
  onRestart: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pinPrompt = useBoothText('booth.operator.pin');
  const manualEmergency = useBoothText('booth.operator.manualEmergency');
  const patientLeftLabel = useBoothText('booth.operator.patientLeft');
  const restartLabel = useBoothText('booth.operator.restart');

  const requiredPin =
    (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_OPERATOR_PIN) || DEMO_PIN;

  async function triggerEmergency() {
    setBusy(true);
    const r = await postEmergency(sessionId, 'Operator-triggered');
    setBusy(false);
    if (!r.ok) {
      setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
      return;
    }
    onEmergency();
    setOpen(false);
  }

  async function triggerPatientLeft() {
    setBusy(true);
    const r = await postPatientLeft(sessionId);
    setBusy(false);
    if (!r.ok) {
      setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
      return;
    }
    onPatientLeft();
    setOpen(false);
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-4 right-4 rounded-full bg-neutral-800 px-4 py-2 text-sm text-white shadow-lg hover:bg-neutral-700"
      >
        Operator
      </button>
    );
  }

  return (
    <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col gap-4 bg-white p-6 shadow-2xl">
      <header className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">Operator</h2>
        <button
          type="button"
          onClick={() => { setOpen(false); setUnlocked(false); setPin(''); }}
          className="text-neutral-500 hover:text-neutral-900"
        >
          ✕
        </button>
      </header>

      {!unlocked ? (
        <div className="flex flex-col gap-3">
          <p>{pinPrompt}</p>
          <input
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (pin === requiredPin) setUnlocked(true);
                else setError('Wrong PIN');
              }
            }}
            inputMode="numeric"
            type="password"
            className="rounded-xl border border-neutral-300 px-4 py-3 text-2xl tracking-widest"
          />
          <BigButton
            onClick={() => (pin === requiredPin ? setUnlocked(true) : setError('Wrong PIN'))}
            variant="primary"
          >
            →
          </BigButton>
          {error ? <p className="text-red-600">{error}</p> : null}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <BigButton onClick={triggerEmergency} variant="danger" disabled={busy}>
            🚨 {manualEmergency}
          </BigButton>
          <BigButton onClick={triggerPatientLeft} variant="no" disabled={busy}>
            👋 {patientLeftLabel}
          </BigButton>
          <BigButton onClick={() => { onRestart(); setOpen(false); }} variant="ghost" disabled={busy}>
            🔁 {restartLabel}
          </BigButton>
          {error ? <p className="text-red-600">{error}</p> : null}
        </div>
      )}
    </aside>
  );
}
