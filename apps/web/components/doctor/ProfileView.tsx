'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { KeyNotSet } from '@/components/KeyNotSet';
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
    <div className="min-h-screen bg-gray-50">
      <header className="flex items-center justify-between border-b bg-white px-4 py-3">
        <Link href="/doctor" className="text-sm font-semibold text-blue-700 hover:underline">
          ← Queue
        </Link>
        <h1 className="text-lg font-bold">Profile</h1>
        <span />
      </header>
      <main className="mx-auto max-w-2xl space-y-4 p-4">
        {me && (
          <section className="rounded-lg border bg-white p-4">
            <p className="text-lg font-semibold">{me.name}</p>
            <p className="text-sm text-gray-600">
              {me.qualification} · Reg. {me.registrationNumber} · {me.specialties.join(', ')}
            </p>
          </section>
        )}

        <section className="space-y-2 rounded-lg border bg-white p-4">
          <h2 className="font-semibold">Signature</h2>
          <p className="text-sm text-gray-600">Printed on prescriptions you sign. Prescriptions already signed keep the signature they were signed with.</p>
          {me?.signatureUrl && !redraw ? (
            <div className="flex items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- stored signature */}
              <img src={me.signatureUrl} alt="Your signature" className="h-14 rounded border bg-white p-1" />
              <button onClick={() => setRedraw(true)} className="rounded border px-3 py-1 text-sm">
                Draw again
              </button>
            </div>
          ) : (
            <SignaturePad onSave={saveSignature} />
          )}
        </section>

        <section className="space-y-3 rounded-lg border bg-white p-4">
          <h2 className="font-semibold">Your voice on explanation calls (optional)</h2>
          <p className="text-sm text-gray-600">
            Patients can hear prescription explanations in your voice. Calls always start by saying they are from Nuskha&apos;s automated assistant.
          </p>
          {!voice ? (
            <p className="text-sm text-gray-500">Loading…</p>
          ) : !voice.enabled ? (
            <p className="rounded bg-gray-100 p-3 text-sm text-gray-700">
              Voice clone is switched off for this deployment (VOICE_CLONE_ENABLED=false). The standard voice is used.
            </p>
          ) : !voice.keySet ? (
            <KeyNotSet keyName="ELEVENLABS_API_KEY" feature="Doctor voice clone (the standard voice is used)" />
          ) : voice.consent && voice.hasVoice ? (
            <div className="space-y-2">
              <p className="rounded bg-green-50 p-3 text-sm text-green-900">✓ Your voice is on. Consent recorded ({voice.consentVersion}).</p>
              <button onClick={() => void withdraw()} disabled={!!busy} className="rounded border border-red-600 px-3 py-1 text-sm text-red-700">
                Withdraw consent and delete my voice
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1" />
                <span>{voice.consentText}</span>
              </label>
              {agree && (
                <div className="space-y-2">
                  <p className="text-sm text-gray-600">
                    Read any text aloud for {MIN_SECONDS}–{MAX_SECONDS} seconds in a quiet room (for example, explain a common prescription).
                  </p>
                  {rec.recording ? (
                    <button onClick={() => void stopRecording()} className="animate-pulse rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white">
                      ■ Stop ({elapsed}s)
                    </button>
                  ) : (
                    <button onClick={() => void startRecording()} disabled={!rec.supported || !!busy} className="rounded-full bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                      🎤 {recorded ? 'Record again' : 'Start recording'}
                    </button>
                  )}
                  {rec.error && <p className="text-xs text-red-700">{rec.error}</p>}
                  {recorded && (
                    <div className="space-y-2">
                      <audio controls src={recorded.url} className="w-full" />
                      {recorded.seconds < MIN_SECONDS ? (
                        <p className="text-sm text-amber-700">Please record at least {MIN_SECONDS} seconds ({recorded.seconds}s so far).</p>
                      ) : (
                        <button onClick={() => void submitVoice()} disabled={!!busy} className="rounded bg-green-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                          Use this recording and create my voice
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {busy && <p className="text-sm text-gray-600">{busy}</p>}
          {message && <p className="text-sm text-gray-800">{message}</p>}
        </section>
      </main>
    </div>
  );
}
