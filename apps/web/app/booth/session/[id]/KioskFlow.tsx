'use client';
import { useEffect, useState } from 'react';
import type { LangCode } from '@nuskha/contracts';
import { ConfirmationScreen } from '@/components/booth/ConfirmationScreen';
import { ConsentScreen } from '@/components/booth/ConsentScreen';
import { EmergencyScreen } from '@/components/booth/EmergencyScreen';
import { FinalConsentScreen } from '@/components/booth/FinalConsentScreen';
import { IdentifyScreen } from '@/components/booth/IdentifyScreen';
import { LanguagePicker } from '@/components/booth/LanguagePicker';
import { OperatorPanel } from '@/components/booth/OperatorPanel';
import { ReportScreen } from '@/components/booth/ReportScreen';
import { TalkScreen } from '@/components/booth/TalkScreen';
import { VitalsScreen } from '@/components/booth/VitalsScreen';
import { WaitingScreen } from '@/components/booth/WaitingScreen';
import { confirmAll, fetchStatus, hasSpeechKey } from '@/components/booth/api';
import { BoothI18nProvider } from '@/components/booth/i18n-context';

export function KioskFlow({
  sessionId,
  initialState,
  initialLanguage,
}: {
  sessionId: string;
  initialState: string;
  initialLanguage: string | null;
}) {
  const [state, setState] = useState<string>(initialState);
  const [language, setLanguage] = useState<LangCode | null>(initialLanguage as LangCode | null);
  const [emergency, setEmergency] = useState(false);
  const [teleManas, setTeleManas] = useState(false);
  const [voiceAvailable, setVoiceAvailable] = useState(true);
  // Client-side gate between CONFIRMATION and CASE_SUBMITTED: the final consent sheet.
  const [finalConsentPending, setFinalConsentPending] = useState(false);

  useEffect(() => {
    void fetchStatus().then((r) => {
      if (r.ok) setVoiceAvailable(hasSpeechKey(r.data));
    });
  }, []);

  if (state === 'LANGUAGE_SELECT' || !language) {
    return (
      <LanguagePicker
        sessionId={sessionId}
        onPicked={(lang) => {
          setLanguage(lang);
          setState('CONSENT');
        }}
      />
    );
  }

  const panel = (
    <OperatorPanel
      sessionId={sessionId}
      onEmergency={() => setEmergency(true)}
      onPatientLeft={() => (window.location.href = '/booth')}
      onRestart={() => (window.location.href = '/booth')}
    />
  );

  let body: React.ReactNode;
  if (emergency || state === 'EMERGENCY') {
    body = <EmergencyScreen teleManas={teleManas} />;
  } else if (state === 'END') {
    body = (
      <main className="flex min-h-[80vh] items-center justify-center p-10 text-center text-3xl">
        Session ended. Thank you.
      </main>
    );
  } else if (state === 'CONSENT') {
    body = (
      <ConsentScreen
        sessionId={sessionId}
        onDone={() => setState('IDENTIFY')}
        onEnded={() => setState('END')}
      />
    );
  } else if (state === 'IDENTIFY') {
    body = (
      <IdentifyScreen
        sessionId={sessionId}
        onDone={() => setState('CHIEF_COMPLAINT')}
      />
    );
  } else if (
    state === 'CHIEF_COMPLAINT' ||
    state === 'REDFLAG_CHECK' ||
    state === 'ADAPTIVE_QUESTIONS'
  ) {
    body = (
      <TalkScreen
        sessionId={sessionId}
        voiceAvailable={voiceAvailable}
        onStateChange={(next, emergencyFlag) => {
          setState(next);
          if (emergencyFlag) setEmergency(true);
          setTeleManas(false);
        }}
      />
    );
  } else if (state === 'VITALS') {
    body = (
      <VitalsScreen
        sessionId={sessionId}
        onDone={() => setState('REPORT_UPLOAD')}
        onEmergency={() => setEmergency(true)}
      />
    );
  } else if (state === 'REPORT_UPLOAD') {
    body = (
      <ReportScreen sessionId={sessionId} onDone={() => setState('CONFIRMATION')} />
    );
  } else if (state === 'CONFIRMATION') {
    if (finalConsentPending) {
      body = (
        <FinalConsentScreen
          sessionId={sessionId}
          onDone={async () => {
            // Server state is still CONFIRMATION; move it to CASE_SUBMITTED now
            // that all mandatory consents (DATA + SHARE_DOCTOR) are in.
            const r = await confirmAll(sessionId);
            setFinalConsentPending(false);
            if (r.ok) setState('CASE_SUBMITTED');
            else console.warn('confirmAll failed', r);
          }}
          onShareRefused={() => {
            // Patient refused to share with a doctor → no routing possible.
            // End the session client-side; operator closes via panel.
            setFinalConsentPending(false);
            setState('END');
          }}
        />
      );
    } else {
      body = (
        <ConfirmationScreen
          sessionId={sessionId}
          onConfirmed={() => setFinalConsentPending(true)}
        />
      );
    }
  } else if (
    state === 'CASE_SUBMITTED' ||
    state === 'WAITING_FOR_DOCTOR' ||
    state === 'LIVE_CONSULT'
  ) {
    body = (
      <WaitingScreen
        sessionId={sessionId}
        state={state}
        onRxReady={() => setState('RX_READY')}
      />
    );
  } else if (state === 'RX_READY' || state === 'FOLLOWUP_OPT_IN') {
    body = (
      <main className="mx-auto flex min-h-[80vh] max-w-xl flex-col items-center justify-center gap-6 p-10 text-center">
        <h2 className="text-5xl font-bold">🖨️ Prescription printed</h2>
        <p className="text-neutral-600">A follow-up call will come to your phone shortly.</p>
      </main>
    );
  } else {
    body = (
      <main className="mx-auto flex min-h-[80vh] max-w-xl flex-col items-center justify-center gap-6 p-10 text-center">
        <h2 className="text-4xl font-bold">{state.replace(/_/g, ' ')}</h2>
      </main>
    );
  }

  return (
    <BoothI18nProvider lang={language}>
      {body}
      {panel}
    </BoothI18nProvider>
  );
}
