'use client';
import { useEffect, useState } from 'react';
import type { LangCode } from '@nuskha/contracts';
import { ConfirmationScreen } from '@/components/booth/ConfirmationScreen';
import { ConsentScreen } from '@/components/booth/ConsentScreen';
import { EmergencyScreen } from '@/components/booth/EmergencyScreen';
import { IdentifyScreen } from '@/components/booth/IdentifyScreen';
import { LanguagePicker } from '@/components/booth/LanguagePicker';
import { OperatorPanel } from '@/components/booth/OperatorPanel';
import { ReportScreen } from '@/components/booth/ReportScreen';
import { TalkScreen } from '@/components/booth/TalkScreen';
import { VitalsScreen } from '@/components/booth/VitalsScreen';
import { fetchStatus, hasSpeechKey } from '@/components/booth/api';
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
    body = (
      <ConfirmationScreen
        sessionId={sessionId}
        onConfirmed={() => setState('CASE_SUBMITTED')}
      />
    );
  } else {
    body = (
      <main className="mx-auto flex min-h-[80vh] max-w-xl flex-col items-center justify-center gap-6 p-10 text-center">
        <h2 className="text-4xl font-bold">{state.replace(/_/g, ' ')}</h2>
        <p className="text-neutral-600">
          This screen is coming in D8. The APIs for this state are live.
        </p>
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
