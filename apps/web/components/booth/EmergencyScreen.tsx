'use client';
// Emergency (R2). The patient sees a calm, clear instruction in their language. The OPERATOR must
// notice even if the patient wears the headset (critic A5): flashing border + tab title, a desktop
// notification, an optional alarm tone, and the red-flag reasons in English. "108 called" is logged.
import { useEffect, useState } from 'react';
import { BellRing, Check, HeartHandshake, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Call108 } from '@/components/shared/pictograms';
import { fetchJson } from '@/lib/fetchJson';
import { cn } from '@/lib/cn';
import { useBoothI18n } from './i18n-context';
import { useKiosk, useSpeakOnce } from './kiosk/KioskContext';

export function EmergencyScreen({ teleManas = false }: { teleManas?: boolean }) {
  const { t } = useBoothI18n();
  const { sessionId, setOperatorNote } = useKiosk();
  const [acked, setAcked] = useState(false);
  const [sound, setSound] = useState(false);
  const [reasons, setReasons] = useState<string[]>([]);
  useSpeakOnce(teleManas ? `${t('booth.teleManas.title')}. ${t('booth.teleManas.body')}` : `${t('booth.emergency.title')} ${t('booth.emergency.body')}`);

  useEffect(() => {
    void fetchJson<{ flags: string[] }>(`/api/booth/sessions/${sessionId}/emergency`).then((r) => {
      if (!r.ok) return;
      setReasons(r.data.flags);
      setOperatorNote(`RED FLAG: ${r.data.flags.join(', ') || 'emergency'}. ${teleManas ? 'Connect Tele-MANAS 14416.' : 'Call 108 now.'}`);
    });
  }, [sessionId, setOperatorNote, teleManas]);

  // Operator alert: title flash + notification until acknowledged.
  useEffect(() => {
    if (acked) return;
    const original = document.title;
    let on = false;
    const id = setInterval(() => {
      on = !on;
      document.title = on ? '!! EMERGENCY: call 108 !!' : original;
    }, 900);
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification('Nuskha booth: EMERGENCY', { body: teleManas ? 'Mental-health crisis: Tele-MANAS 14416' : 'Red flag: call 108 now', requireInteraction: true });
      } catch {
        // some browsers need a service worker for notifications; the on-screen alert still runs
      }
    }
    return () => {
      clearInterval(id);
      document.title = original;
    };
  }, [acked, teleManas]);

  // Optional alarm tone for the operator (off by default: the patient may be on the headset).
  useEffect(() => {
    if (!sound || acked) return;
    const ac = new AudioContext();
    const beep = () => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.frequency.value = 880;
      g.gain.value = 0.2;
      o.connect(g).connect(ac.destination);
      o.start();
      o.stop(ac.currentTime + 0.4);
    };
    beep();
    const id = setInterval(beep, 10_000);
    return () => {
      clearInterval(id);
      void ac.close();
    };
  }, [sound, acked]);

  async function ack() {
    await fetchJson(`/api/booth/sessions/${sessionId}/emergency/ack`, { method: 'POST' });
    setAcked(true);
    setOperatorNote(teleManas ? 'Tele-MANAS connected (logged). Stay with the patient.' : '108 called (logged). Stay with the patient until help arrives.');
  }

  const tone = teleManas ? 'border-info bg-info-bg text-info' : 'border-emergency bg-emergency text-white';

  return (
    <div className={cn('flex w-full flex-1 flex-col gap-5', !acked && !teleManas && 'rounded-xl outline outline-4 outline-emergency motion-safe:animate-pulse')}>
      <section className={cn('flex flex-1 flex-col items-center justify-center gap-5 rounded-xl border-4 p-8 text-center', tone)}>
        {teleManas ? <HeartHandshake aria-hidden className="size-24" strokeWidth={1.5} /> : <Call108 title="Call 108" size={112} />}
        <h1 className="text-display font-semibold">{teleManas ? t('booth.teleManas.title') : t('booth.emergency.title')}</h1>
        <p className="max-w-3xl text-h2">{teleManas ? t('booth.teleManas.body') : t('booth.emergency.body')}</p>
        {teleManas && (
          <p dir="ltr" className="text-display font-semibold tabular-nums">
            14416
          </p>
        )}
      </section>
      <section lang="en" dir="ltr" className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-emergency-border bg-card p-4">
        <BellRing aria-hidden className="size-6 text-emergency" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-title font-semibold text-emergency">{teleManas ? 'Operator: connect Tele-MANAS 14416 now' : 'Operator: call 108 now'}</span>
          <span className="truncate text-small text-secondary-foreground">Red flag: {reasons.join(' · ') || 'loading…'}</span>
        </div>
        <Button variant="secondary" onClick={() => setSound((s) => !s)} aria-pressed={sound}>
          {sound ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />} Alarm {sound ? 'on' : 'off'}
        </Button>
        <Button variant={acked ? 'secondary' : 'danger'} size="lg" onClick={() => void ack()} disabled={acked}>
          <Check aria-hidden strokeWidth={3} />
          {acked ? (teleManas ? 'Tele-MANAS called' : '108 called') : teleManas ? 'Tele-MANAS called' : '108 called'}
        </Button>
      </section>
    </div>
  );
}
