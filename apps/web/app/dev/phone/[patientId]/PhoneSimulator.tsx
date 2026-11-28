'use client';
// Phone simulator (A6): the default call path, no keys needed. Looks like a phone: idle → incoming call
// (ringtone, Answer/Decline) → in-call captions + audio → keypad / hold-to-speak when the call asks → ended.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ROOMS } from '@nuskha/contracts';
import { KeyNotSet } from '@/components/KeyNotSet';
import { useRealtime } from '@/components/useRealtime';
import { fetchJson } from '@/lib/fetchJson';

type Seg = { text: string; textEn?: string; audioUrl: string };
type Turn = {
  callId: string;
  type: string;
  status: string;
  language: string;
  say: Seg[];
  gather: { stepId: string; kind: 'speech' | 'dtmf' | 'both'; expect: string } | null;
  end: boolean;
  heard?: { transcript: string; transcriptEn: string; outcome: string };
};
type Phone = { patientId: string; firstName: string; phoneMasked: string; ringing: { callId: string; type: string } | null };
type State =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'idle' }
  | { kind: 'ringing'; callId: string }
  | { kind: 'incall'; turn: Turn; index: number; waiting: boolean }
  | { kind: 'ended' };

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
const SPEECH_KEY = 'SARVAM_API_KEY or OPENAI_API_KEY';

function useRingtone(on: boolean) {
  useEffect(() => {
    if (!on) return;
    let ctx: AudioContext | null = null;
    let timer: number | undefined;
    try {
      ctx = new AudioContext();
      const ring = () => {
        if (!ctx) return;
        for (let i = 0; i < 2; i++) {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.frequency.value = i ? 480 : 440;
          g.gain.value = 0.06;
          o.connect(g).connect(ctx.destination);
          o.start(ctx.currentTime);
          o.stop(ctx.currentTime + 1.2);
        }
      };
      ring();
      timer = window.setInterval(ring, 3000);
    } catch {
      // ringtone is best-effort (autoplay may be blocked until a tap)
    }
    return () => {
      window.clearInterval(timer);
      void ctx?.close();
    };
  }, [on]);
}

// Status-bar clock: browser-only (server renders '' so hydration always matches).
const subscribeMinute = (cb: () => void) => {
  const t = window.setInterval(cb, 15_000);
  return () => window.clearInterval(t);
};
const clockNow = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
function useClock() {
  return useSyncExternalStore(subscribeMinute, clockNow, () => '');
}

function PhoneRealtime({ patientId, onIncoming }: { patientId: string; onIncoming: (callId: string) => void }) {
  useRealtime(ROOMS.phone(patientId), { 'call:incoming': (p: { callId: string }) => onIncoming(p.callId) });
  return null;
}

export function PhoneSimulator({ patientParam }: { patientParam: string }) {
  const [phone, setPhone] = useState<Phone | null>(null);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [speechMissing, setSpeechMissing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [lastHeard, setLastHeard] = useState<Turn['heard'] | null>(null);
  const [ffNote, setFfNote] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state; // latest state for the poll/realtime callbacks
  }, [state]);

  useRingtone(state.kind === 'ringing');

  // Who is this phone? (+ fallback poll for a ringing call if realtime is down)
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const r = await fetchJson<Phone>(`/api/dev/phone/${encodeURIComponent(patientParam)}`, { cache: 'no-store' });
      if (cancelled) return;
      if (!r.ok) {
        if (stateRef.current.kind === 'loading') setState({ kind: 'error', message: 'Phone not found. Run the demo seed (pnpm db:seed).' });
        return;
      }
      setPhone(r.data);
      const s = stateRef.current;
      if (s.kind === 'loading') setState(r.data.ringing ? { kind: 'ringing', callId: r.data.ringing.callId } : { kind: 'idle' });
      else if ((s.kind === 'idle' || s.kind === 'ended') && r.data.ringing) setState({ kind: 'ringing', callId: r.data.ringing.callId });
    };
    void load();
    const t = window.setInterval(load, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [patientParam]);

  const onIncoming = useCallback((callId: string) => {
    const s = stateRef.current;
    if (s.kind === 'idle' || s.kind === 'ended') setState({ kind: 'ringing', callId });
  }, []);

  const post = async (callId: string, body: FormData | object) => {
    const init: RequestInit =
      body instanceof FormData ? { method: 'POST', body } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
    return fetchJson<Turn & { declined?: boolean }>(`/api/telephony/calls/${callId}/respond`, init);
  };

  const showTurn = (t: Turn) => {
    if (t.heard) setLastHeard(t.heard);
    setState({ kind: 'incall', turn: t, index: 0, waiting: false });
  };

  // A7 demo: fire the next reminder / check-in now (the call then rings like a real one).
  const fastForward = async (type: 'REMINDER' | 'CHECKIN') => {
    if (!phone) return;
    setFfNote('Calling…');
    const r = await fetchJson<{ medicines?: string; day?: number }>('/api/dev/followup/trigger', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ patientId: phone.patientId, type }),
    });
    if (r.ok) setFfNote(type === 'REMINDER' ? `Reminder: ${r.data.medicines ?? ''}` : `Check-in, day ${r.data.day}`);
    else setFfNote('error' in r && r.error === 'NO_PLAN' ? 'No reminder plan yet: say “yes” to reminders on the explanation call.' : `Nothing to fire (${'error' in r ? r.error : 'error'})`);
  };

  const answer = async (callId: string) => {
    const r = await post(callId, { action: 'answer' });
    if (r.ok) showTurn(r.data);
    else setState({ kind: 'ended' });
  };
  const decline = async (callId: string) => {
    await post(callId, { action: 'decline' });
    setState({ kind: 'idle' });
  };

  // Play the current segment; captions-only segments (no audio) advance on a timer.
  const current = state.kind === 'incall' ? state.turn.say[state.index] : undefined;
  const advance = useCallback(() => {
    setState((s) => {
      if (s.kind !== 'incall') return s;
      if (s.index + 1 < s.turn.say.length) return { ...s, index: s.index + 1 };
      if (s.turn.end) return { kind: 'ended' };
      return { ...s, index: s.turn.say.length - 1, waiting: true };
    });
  }, []);

  useEffect(() => {
    if (state.kind !== 'incall' || state.waiting || !current) return;
    if (current.audioUrl && audio.current) {
      audio.current.src = current.audioUrl;
      audio.current.play().catch(() => window.setTimeout(advance, 2500));
      return;
    }
    const t = window.setTimeout(advance, Math.min(9000, Math.max(2200, current.text.length * 55)));
    return () => window.clearTimeout(t);
  }, [state, current, advance]);

  useEffect(() => {
    if (state.kind !== 'ended') return;
    const t = window.setTimeout(() => setState({ kind: 'idle' }), 4000);
    return () => window.clearTimeout(t);
  }, [state.kind]);

  const press = async (key: string) => {
    if (state.kind !== 'incall' || !state.waiting || !state.turn.gather) return;
    const r = await post(state.turn.callId, { stepId: state.turn.gather.stepId, digit: key });
    if (r.ok) showTurn(r.data);
  };

  const startTalk = async () => {
    if (speechMissing || state.kind !== 'incall' || !state.waiting) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size > 0 && chunks.current.push(e.data);
      r.start();
      rec.current = r;
      setRecording(true);
    } catch {
      setSpeechMissing(true);
    }
  };
  const stopTalk = async () => {
    const r = rec.current;
    if (!r || state.kind !== 'incall' || !state.turn.gather) return;
    const blob = await new Promise<Blob>((resolve) => {
      r.onstop = () => {
        r.stream.getTracks().forEach((t) => t.stop());
        resolve(new Blob(chunks.current, { type: r.mimeType || 'audio/webm' }));
      };
      r.stop();
    });
    rec.current = null;
    setRecording(false);
    const fd = new FormData();
    fd.append('stepId', state.turn.gather.stepId);
    fd.append('audio', blob, 'answer.webm');
    const res = await post(state.turn.callId, fd);
    if (res.ok) showTurn(res.data);
    else if ('keyNotSet' in res) setSpeechMissing(true);
  };

  const anyMissingAudio = state.kind === 'incall' && state.turn.say.some((s) => !s.audioUrl);
  const gather = state.kind === 'incall' && state.waiting ? state.turn.gather : null;
  const clock = useClock();

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-200 p-3">
      {phone && <PhoneRealtime patientId={phone.patientId} onIncoming={onIncoming} />}
      <audio ref={audio} onEnded={advance} onError={() => window.setTimeout(advance, 1500)} className="hidden" />

      <div className="flex h-[min(760px,calc(100vh-24px))] w-full max-w-[380px] flex-col overflow-hidden rounded-[2.5rem] border-[10px] border-gray-900 bg-gray-950 text-white shadow-2xl">
        <div className="flex justify-between px-6 pt-3 text-xs text-gray-400">
          <span>{clock}</span>
          <span>Nuskha sim · {phone?.phoneMasked ?? '…'}</span>
        </div>

        <div className="flex flex-1 flex-col px-5 py-4">
          {state.kind === 'loading' && <p className="m-auto text-gray-400">Starting…</p>}
          {state.kind === 'error' && <p className="m-auto text-center text-red-300">{state.message}</p>}

          {(state.kind === 'idle' || state.kind === 'ended') && (
            <div className="m-auto text-center">
              <div className="text-5xl">📱</div>
              <p className="mt-3 text-lg">{state.kind === 'ended' ? 'Call ended' : `Hi ${phone?.firstName ?? ''}`}</p>
              <p className="mt-1 text-sm text-gray-400">{state.kind === 'ended' ? '' : 'Waiting for calls from Nuskha Health…'}</p>
              {state.kind === 'idle' && (
                <div className="mt-8 flex flex-col gap-2">
                  <button onClick={() => void fastForward('REMINDER')} className="rounded-full bg-gray-800 px-4 py-2 text-sm hover:bg-gray-700">
                    ⏩ Day 2, 8:00 AM (reminder)
                  </button>
                  <button onClick={() => void fastForward('CHECKIN')} className="rounded-full bg-gray-800 px-4 py-2 text-sm hover:bg-gray-700">
                    ⏩ Day 3, 10:00 AM (check-in)
                  </button>
                  {ffNote && <p className="text-xs text-gray-400">{ffNote}</p>}
                </div>
              )}
            </div>
          )}

          {state.kind === 'ringing' && (
            <div className="flex flex-1 flex-col items-center justify-between py-10">
              <div className="text-center">
                <p className="text-sm text-gray-400">Incoming call</p>
                <p className="mt-2 text-3xl font-semibold">Nuskha Health</p>
                <div className="mx-auto mt-6 h-20 w-20 animate-pulse rounded-full bg-green-600/30 text-center text-5xl leading-[5rem]">📞</div>
              </div>
              <div className="flex w-full justify-around">
                <button onClick={() => void decline(state.callId)} className="h-16 w-16 rounded-full bg-red-600 text-2xl" aria-label="Decline">
                  ✕
                </button>
                <button onClick={() => void answer(state.callId)} className="h-16 w-16 rounded-full bg-green-600 text-2xl" aria-label="Answer">
                  ✓
                </button>
              </div>
            </div>
          )}

          {state.kind === 'incall' && (
            <div className="flex flex-1 flex-col">
              <p className="text-center text-sm text-gray-400">Nuskha Health · {state.turn.type.replace('_', ' ').toLowerCase()}</p>
              <div className="mt-4 flex-1 overflow-y-auto rounded-2xl bg-gray-900 p-4">
                {current && (
                  <>
                    <p className="text-xl leading-snug" lang={state.turn.language}>
                      {current.text}
                    </p>
                    {current.textEn && <p className="mt-2 text-xs text-gray-400">{current.textEn}</p>}
                  </>
                )}
                {lastHeard && (
                  <p className="mt-3 border-t border-gray-800 pt-2 text-xs text-gray-500">
                    You said: “{lastHeard.transcript}” → {lastHeard.outcome.toLowerCase()}
                  </p>
                )}
              </div>
              {anyMissingAudio && (
                <div className="mt-2 text-xs text-gray-900">
                  <KeyNotSet keyName={SPEECH_KEY} feature="Spoken call audio (captions only)" />
                </div>
              )}

              {gather ? (
                <div className="mt-3">
                  <div className="grid grid-cols-3 gap-2">
                    {KEYS.map((k) => (
                      <button key={k} onClick={() => void press(k)} className="h-12 rounded-full bg-gray-800 text-xl active:bg-gray-600">
                        {k}
                      </button>
                    ))}
                  </div>
                  {speechMissing ? (
                    <div className="mt-2 text-xs text-gray-900">
                      <KeyNotSet keyName={SPEECH_KEY} feature="Spoken answers (use the keypad)" />
                    </div>
                  ) : (
                    <button
                      onPointerDown={() => void startTalk()}
                      onPointerUp={() => void stopTalk()}
                      onPointerLeave={() => recording && void stopTalk()}
                      className={`mt-3 w-full touch-none rounded-full py-3 text-base font-semibold ${recording ? 'bg-red-600' : 'bg-blue-600'}`}
                    >
                      {recording ? '● Listening… release to send' : '🎤 Hold to speak'}
                    </button>
                  )}
                  {gather.expect === 'TEACHBACK' && <p className="mt-1 text-center text-xs text-gray-400">Answer in your own words (hold to speak).</p>}
                </div>
              ) : (
                <p className="mt-3 text-center text-xs text-gray-500">
                  {state.index + 1}/{state.turn.say.length} · listening…
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
