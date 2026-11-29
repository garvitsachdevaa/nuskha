'use client';
// Booth kiosk state machine → screens, inside one KioskShell (spec §6.2).
import { useEffect, useState } from 'react';
import type { LangCode } from '@nuskha/contracts';
import { ConfirmationScreen } from '@/components/booth/ConfirmationScreen';
import { ConsentScreen } from '@/components/booth/ConsentScreen';
import { EndScreen, RxReadyScreen } from '@/components/booth/DoneScreens';
import { EmergencyScreen } from '@/components/booth/EmergencyScreen';
import { IdentifyScreen } from '@/components/booth/IdentifyScreen';
import { LanguageScreen } from '@/components/booth/LanguageScreen';
import { ReportScreen } from '@/components/booth/ReportScreen';
import { TalkScreen } from '@/components/booth/TalkScreen';
import { VitalsScreen } from '@/components/booth/VitalsScreen';
import { WaitingScreen } from '@/components/booth/WaitingScreen';
import { fetchStatus, hasSpeechKey } from '@/components/booth/api';
import { BoothI18nProvider } from '@/components/booth/i18n-context';
import { KioskProvider } from '@/components/booth/kiosk/KioskContext';
import { KioskShell } from '@/components/booth/kiosk/KioskShell';

export function KioskFlow({
  sessionId,
  initialState,
  initialLanguage,
  boothName,
}: {
  sessionId: string;
  initialState: string;
  initialLanguage: string | null;
  boothName: string;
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

  const shownState = emergency ? 'EMERGENCY' : !language ? 'LANGUAGE_SELECT' : state;
  const lang = language ?? 'en-IN';

  let body: React.ReactNode;
  if (!language || state === 'LANGUAGE_SELECT') {
    body = (
      <LanguageScreen
        sessionId={sessionId}
        onPicked={(l) => {
          setLanguage(l);
          setState('CONSENT');
        }}
      />
    );
  } else if (emergency || state === 'EMERGENCY') {
    body = <EmergencyScreen teleManas={teleManas} />;
  } else if (state === 'END') {
    body = <EndScreen />;
  } else if (state === 'CONSENT') {
    body = <ConsentScreen sessionId={sessionId} onDone={() => setState('IDENTIFY')} onEnded={() => setState('END')} />;
  } else if (state === 'IDENTIFY') {
    body = <IdentifyScreen sessionId={sessionId} onDone={() => setState('CHIEF_COMPLAINT')} />;
  } else if (state === 'CHIEF_COMPLAINT' || state === 'REDFLAG_CHECK' || state === 'ADAPTIVE_QUESTIONS') {
    body = (
      <TalkScreen
        sessionId={sessionId}
        voiceAvailable={voiceAvailable}
        onStateChange={(next, emergencyFlag, teleManasFlag) => {
          setState(next);
          if (emergencyFlag) setEmergency(true);
          setTeleManas(teleManasFlag);
        }}
      />
    );
  } else if (state === 'VITALS') {
    body = <VitalsScreen sessionId={sessionId} onDone={() => setState('REPORT_UPLOAD')} onEmergency={() => setEmergency(true)} />;
  } else if (state === 'REPORT_UPLOAD') {
    body = <ReportScreen sessionId={sessionId} onDone={() => setState('CONFIRMATION')} />;
  } else if (state === 'CONFIRMATION') {
    body = <ConfirmationScreen sessionId={sessionId} onConfirmed={() => setState('CASE_SUBMITTED')} />;
  } else if (state === 'CASE_SUBMITTED' || state === 'WAITING_FOR_DOCTOR' || state === 'LIVE_CONSULT') {
    body = <WaitingScreen sessionId={sessionId} state={state} onRxReady={() => setState('RX_READY')} />;
  } else if (state === 'RX_READY' || state === 'FOLLOWUP_OPT_IN') {
    body = <RxReadyScreen />;
  } else {
    body = <EndScreen />;
  }

  return (
    <BoothI18nProvider lang={lang as LangCode}>
      <KioskProvider key={lang} sessionId={sessionId} lang={lang} boothName={boothName}>
        <KioskShell state={shownState} onEmergency={() => setEmergency(true)}>
          {body}
        </KioskShell>
      </KioskProvider>
    </BoothI18nProvider>
  );
}
