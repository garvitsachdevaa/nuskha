'use client';
import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, Mic, PenLine, Square } from 'lucide-react';
import { KeyNotSet } from '@/components/KeyNotSet';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/controls';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { SkeletonRows } from '@/components/shared/states';
import { Callout, VerifiedPill } from '@/components/shared/status';
import { fetchJson } from '@/lib/fetchJson';
import type { DoctorMe } from './types';
import { getJson, sendJson } from './api';
import { SignaturePad } from './SignaturePad';
import { useRecorder } from './useRecorder';

type VoiceStatus = { enabled: boolean; keySet: boolean; consent: boolean; hasVoice: boolean; consentText: string; consentVersion: string };

const MIN_SECONDS = 60;
const MAX_SECONDS = 120;

/** Doctor profile (A4 signature + A8 consented voice clone, R14). */
export function ProfileView() {
  const [me, setMe] = useState<DoctorMe | null>(null);
  const [voice, setVoice] = useState<VoiceStatus | null>(null);
  const [redraw, setRedraw] = useState(false);
  const [agree, setAgree] = useState(false);
  const [recorded, setRecorded] = useState<{ blob: Blob; seconds: number; url: string } | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const rec = useRecorder();

  const load = useCallback(async () => {
    const [m, v] = await Promise.all([getJson<DoctorMe>('/api/doctor/me'), getJson<VoiceStatus>('/api/doctor/me/voice')]);
    if (m.ok) setMe(m.data);
    if (v.ok) setVoice(v.data);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getJson<DoctorMe>('/api/doctor/me'), getJson<VoiceStatus>('/api/doctor/me/voice')]).then(([m, v]) => {
      if (cancelled) return;
      if (m.ok) setMe(m.data);
      if (v.ok) setVoice(v.data);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const stopRecording = useCallback(async () => {
    const blob = await rec.stop();
    const seconds = startedAt ? Math.round((Date.now() - startedAt) / 1000) : 0;
    setStartedAt(null);
    if (blob) setRecorded({ blob, seconds, url: URL.createObjectURL(blob) });
  }, [rec, startedAt]);

  useEffect(() => {
    if (!startedAt) return;
    const t = window.setInterval(() => {
      const s = Math.floor((Date.now() - startedAt) / 1000);
      setElapsed(s);
      if (s >= MAX_SECONDS) void stopRecording();
    }, 500);
    return () => window.clearInterval(t);
  }, [startedAt, stopRecording]);

  const startRecording = async () => {
    if (recorded) URL.revokeObjectURL(recorded.url);
    setRecorded(null);
    setMessage(null);
    await rec.start();
    setStartedAt(Date.now());
    setElapsed(0);
  };

  const saveSignature = async (dataUrl: string) => {
    const r = await sendJson('/api/doctor/me/signature', 'POST', { dataUrl });
    if (r.ok) {
      setRedraw(false);
      await load();
    }
    return r.ok;
  };

  const submitVoice = async () => {
    if (!recorded || !voice) return;
    setBusy('Creating your voice…');
    const fd = new FormData();
    fd.append('audio', recorded.blob, 'consent.webm');
    fd.append('consent', 'yes');
    fd.append('consentVersion', voice.consentVersion);
    const r = await fetchJson<VoiceStatus>('/api/doctor/me/voice', { method: 'POST', body: fd });
    setBusy(null);
    if (r.ok) {
      setVoice(r.data);
      setRecorded(null);
      setAgree(false);
      setMessage('Your voice is ready. Explanation calls for prescriptions you sign will use it.');
    } else setMessage('keyNotSet' in r ? 'ElevenLabs key not set.' : `Could not create the voice (${r.error}).`);
  };

  const withdraw = async () => {
    setBusy('Withdrawing…');
    const r = await fetchJson<VoiceStatus>('/api/doctor/me/voice', { method: 'DELETE' });
    setBusy(null);
    if (r.ok) {
      setVoice(r.data);
      setMessage('Consent withdrawn. The standard voice is used and your voice copy was deleted.');
    }
  };

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6 sm:px-6">
      <h1 className="text-h2 font-semibold">Profile</h1>
      {me ? (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-4 pt-5">
            <span className="flex size-14 items-center justify-center rounded-full bg-primary-subtle text-h3 font-semibold text-link">
              {me.name.replace(/^Dr\.?\s*/i, '').split(/\s+/).slice(0, 2).map((p) => p[0]).join('')}
            </span>
            <div className="flex min-w-0 flex-col">
              <p className="text-title font-semibold">{me.name}</p>
              <p className="text-small text-secondary-foreground">
                {me.qualification} · {me.specialties.join(', ')}
              </p>
              <p className="text-small text-secondary-foreground">
                Registration <bdi dir="ltr" className="font-mono">{me.registrationNumber}</bdi>
              </p>
            </div>
            <span className="ms-auto">
              <VerifiedPill>Registration verified</VerifiedPill>
            </span>
          </CardContent>
        </Card>
      ) : (
        <SkeletonRows rows={2} />
      )}

      <Card>
        <CardHeader>
          <CardTitle>Signature</CardTitle>
          <CardDescription>Printed on prescriptions you sign. Prescriptions already signed keep the signature they were signed with.</CardDescription>
        </CardHeader>
        <CardContent>
          {me?.signatureUrl && !redraw ? (
            <div className="flex flex-wrap items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- stored signature */}
              <img src={me.signatureUrl} alt="Your signature" className="h-24 w-72 rounded-md border border-border bg-white object-contain p-2" />
              <Button variant="secondary" onClick={() => setRedraw(true)}>
                <PenLine aria-hidden /> Draw again
              </Button>
            </div>
          ) : (
            <SignaturePad onSave={saveSignature} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your voice on explanation calls (optional)</CardTitle>
          <CardDescription>Patients can hear prescription explanations in your voice. Every call still starts by saying it is Nuskha&apos;s automated assistant (R14).</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {!voice ? (
            <SkeletonRows rows={1} />
          ) : !voice.enabled ? (
            <Callout tone="info">Voice cloning is switched off for this service. Calls use the standard AI voice.</Callout>
          ) : !voice.keySet ? (
            <KeyNotSet keyName="ELEVENLABS_API_KEY" feature="Doctor voice (the standard voice is used)" />
          ) : voice.consent && voice.hasVoice ? (
            <>
              <Callout tone="success" icon={BadgeCheck} title="Your voice is on">
                Consent recorded ({voice.consentVersion}).
              </Callout>
              <ConfirmDialog
                trigger={
                  <Button variant="danger-outline" className="self-start" disabled={!!busy}>
                    Withdraw consent and delete my voice
                  </Button>
                }
                title="Withdraw consent?"
                body="Your voice copy is deleted and calls go back to the standard AI voice."
                confirmLabel="Withdraw and delete"
                tone="danger"
                onConfirm={() => withdraw()}
              />
            </>
          ) : (
            <>
              <label className="flex items-start gap-3 text-body">
                <Checkbox checked={agree} onCheckedChange={(v) => setAgree(v === true)} className="mt-1" />
                <span>{voice.consentText}</span>
              </label>
              {agree && (
                <div className="flex flex-col gap-2">
                  <p className="text-small text-secondary-foreground">
                    Read any text aloud for {MIN_SECONDS}–{MAX_SECONDS} seconds in a quiet room (for example, explain a common prescription).
                  </p>
                  {rec.recording ? (
                    <Button variant="danger" className="self-start" onClick={() => void stopRecording()}>
                      <Square aria-hidden className="fill-current" /> Stop (<bdi dir="ltr">{elapsed}s</bdi>)
                    </Button>
                  ) : (
                    <Button className="self-start" onClick={() => void startRecording()} disabled={!rec.supported || !!busy}>
                      <Mic aria-hidden /> {recorded ? 'Record again' : 'Start recording'}
                    </Button>
                  )}
                  {rec.error && <p className="text-small text-emergency">{rec.error}</p>}
                  {recorded && (
                    <div className="flex flex-col gap-2">
                      <audio controls src={recorded.url} className="w-full" />
                      {recorded.seconds < MIN_SECONDS ? (
                        <p className="text-small text-priority">
                          Please record at least {MIN_SECONDS} seconds ({recorded.seconds}s so far).
                        </p>
                      ) : (
                        <Button className="self-start" onClick={() => void submitVoice()} loading={!!busy}>
                          Use this recording and create my voice
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
          {busy && <p className="text-small text-secondary-foreground">{busy}</p>}
          {message && <p className="text-small">{message}</p>}
        </CardContent>
      </Card>
    </main>
  );
}
