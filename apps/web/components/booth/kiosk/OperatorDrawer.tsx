'use client';
// Operator controls. Always English (the operator reads English; the patient's language is on screen).
// PIN-gated so a patient tapping around cannot end the session.
import { useState } from 'react';
import { Bell, KeyRound, LogOut, OctagonAlert, RotateCcw, Volume2 } from 'lucide-react';
import { langMeta } from '@nuskha/i18n/lang-meta';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Callout } from '@/components/shared/status';
import { TranslationStatus } from '@/components/shared/translation';
import { fetchJson } from '@/lib/fetchJson';
import { postEmergency, postPatientLeft } from '../api';
import { useKiosk } from './KioskContext';

const PIN = process.env.NEXT_PUBLIC_OPERATOR_PIN || '1234';

export const STATE_LABEL: Record<string, string> = {
  LANGUAGE_SELECT: 'Choosing language',
  CONSENT: 'Consent',
  IDENTIFY: 'Patient details',
  CHIEF_COMPLAINT: 'Symptoms: chief complaint',
  REDFLAG_CHECK: 'Symptoms: red-flag check',
  ADAPTIVE_QUESTIONS: 'Symptoms: follow-up questions',
  VITALS: 'Vitals',
  REPORT_UPLOAD: 'Reports',
  CONFIRMATION: 'Read-back confirmation',
  CASE_SUBMITTED: 'Submitting to doctor',
  WAITING_FOR_DOCTOR: 'Waiting for doctor',
  LIVE_CONSULT: 'Doctor consult',
  RX_READY: 'Prescription printing',
  FOLLOWUP_OPT_IN: 'Follow-up',
  EMERGENCY: 'EMERGENCY',
  END: 'Session ended',
};

export function OperatorDrawer({ open, onOpenChange, state, onEmergency }: { open: boolean; onOpenChange: (o: boolean) => void; state: string; onEmergency: () => void }) {
  const k = useKiosk();
  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState(false);
  const [flags, setFlags] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notif, setNotif] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  );
  const meta = langMeta(k.lang);

  function close(o: boolean) {
    onOpenChange(o);
    if (!o) {
      setUnlocked(false);
      setPin('');
      setPinError(false);
    }
  }

  function tryPin() {
    if (pin === PIN) {
      setUnlocked(true);
      void fetchJson<{ flags: string[] }>(`/api/booth/sessions/${k.sessionId}/emergency`).then((r) => r.ok && setFlags(r.data.flags));
    } else setPinError(true);
  }

  const restart = () => {
    window.location.href = '/booth';
  };

  return (
    <Sheet open={open} onOpenChange={close}>
      <SheetContent side="end" lang="en" dir="ltr" className="text-body">
        <SheetHeader>
          <SheetTitle>Operator</SheetTitle>
          <SheetDescription>Controls for the booth helper. The patient sees their own language.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-5 px-5 pb-6">
          {!unlocked ? (
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                tryPin();
              }}
            >
              <label htmlFor="op-pin" className="flex items-center gap-2 font-medium">
                <KeyRound aria-hidden className="size-4" /> Operator PIN
              </label>
              <Input id="op-pin" type="password" inputMode="numeric" autoFocus value={pin} onChange={(e) => setPin(e.target.value)} aria-invalid={pinError || undefined} />
              {pinError && <p className="text-small text-emergency">Wrong PIN.</p>}
              <Button type="submit">Unlock</Button>
            </form>
          ) : (
            <>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-lg border border-border p-4">
                <dt className="text-muted-foreground">Step</dt>
                <dd className="font-medium">{STATE_LABEL[state] ?? state}</dd>
                <dt className="text-muted-foreground">Language</dt>
                <dd className="flex flex-wrap items-center gap-2">
                  {meta.englishName} <TranslationStatus lang={k.lang} />
                </dd>
                <dt className="text-muted-foreground">Voice</dt>
                <dd>{k.voiceNote ?? (meta.tts ? 'Spoken prompts on' : 'No voice for this language: read prompts aloud')}</dd>
              </dl>
              {flags.length > 0 && (
                <Callout tone="critical" title="Red flags">
                  {flags.join(' · ')}
                </Callout>
              )}
              <div className="flex flex-col gap-2">
                <Button variant="secondary" size="lg" onClick={k.replay} disabled={!k.canReplay}>
                  <Volume2 aria-hidden /> Replay the last prompt
                </Button>
                {notif === 'default' && (
                  <Button variant="secondary" size="lg" onClick={() => void Notification.requestPermission().then(setNotif)}>
                    <Bell aria-hidden /> Allow emergency notifications
                  </Button>
                )}
                <ConfirmDialog
                  trigger={
                    <Button variant="danger" size="lg">
                      <OctagonAlert aria-hidden /> Manual emergency
                    </Button>
                  }
                  title="Start the emergency protocol?"
                  body="The patient screen switches to the emergency screen. Call 108."
                  confirmLabel="Start emergency"
                  tone="danger"
                  requireReason={{ label: 'What did you see?', placeholder: 'e.g. chest pain, fainted' }}
                  onConfirm={async (reason) => {
                    const r = await postEmergency(k.sessionId, reason);
                    if (!r.ok) return setError('Could not start the emergency. Call 108 directly.');
                    onEmergency();
                    close(false);
                  }}
                />
                <ConfirmDialog
                  trigger={
                    <Button variant="secondary" size="lg">
                      <LogOut aria-hidden /> Patient left
                    </Button>
                  }
                  title="Mark that the patient left?"
                  body="The case is closed as 'patient left' and the booth resets for the next patient."
                  confirmLabel="Patient left"
                  onConfirm={async () => {
                    await postPatientLeft(k.sessionId);
                    restart();
                  }}
                />
                <ConfirmDialog
                  trigger={
                    <Button variant="ghost" size="lg">
                      <RotateCcw aria-hidden /> Restart (new session)
                    </Button>
                  }
                  title="Restart the booth?"
                  body="This screen is cleared. Use this to change language or start over."
                  confirmLabel="Restart"
                  onConfirm={restart}
                />
              </div>
              {error && <p className="text-emergency">{error}</p>}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
