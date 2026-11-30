'use client';
// Phone simulator (A6): the default call path, no keys needed. Looks like a phone: idle → incoming call
// (ringtone, Answer/Decline) → in-call captions + audio → keypad / tap-to-speak when the call asks → ended.
// R14: the caller is labelled as an AI assistant on every screen of the call.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FastForward, FlaskConical, Mic, MicOff, Phone, PhoneOff, Smartphone, Sparkles, Square, Volume2 } from 'lucide-react';
import { ROOMS } from '@nuskha/contracts';
import { langMeta } from '@nuskha/i18n/lang-meta';
import { KeyNotSet } from '@/components/KeyNotSet';
import { Button } from '@/components/ui/button';
import { useNow } from '@/components/shared/Countdown';
import { Monogram } from '@/components/shared/Wordmark';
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
  const [callStart, setCallStart] = useState<number | null>(null);
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(true);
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
    setCallStart(Date.now());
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
  const now = useNow(1000);
  const secs = callStart ? Math.max(0, Math.floor((now - callStart) / 1000)) : 0;
  const callLang = state.kind === 'incall' ? state.turn.language : 'en-IN';
  const capAttrs = { lang: callLang.split('-')[0], dir: langMeta(callLang).dir } as const;

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-ink-200 p-4 lg:flex-row lg:items-start lg:justify-center lg:pt-10">
      {phone && <PhoneRealtime patientId={phone.patientId} onIncoming={onIncoming} />}
      <audio ref={audio} muted={muted} onEnded={advance} onError={() => window.setTimeout(advance, 1500)} className="hidden" />

      {/* Demo controls: outside the phone so the phone stays believable */}
      <aside className="order-2 flex w-full max-w-[380px] flex-col gap-3 rounded-lg border border-border bg-card p-4 lg:order-1 lg:w-72">
        <p className="flex items-center gap-2 text-small font-semibold text-priority">
          <FlaskConical aria-hidden className="size-4" /> Demo controls
        </p>
        <p className="text-small text-secondary-foreground">This phone stands in for {phone?.firstName ?? 'the patient'}&apos;s mobile. Fast-forward a follow-up call:</p>
        <Button variant="secondary" onClick={() => void fastForward('REMINDER')}>
          <FastForward aria-hidden /> Day 2, 8:00 am reminder
        </Button>
        <Button variant="secondary" onClick={() => void fastForward('CHECKIN')}>
          <FastForward aria-hidden /> Day 3, 10:00 am check-in
        </Button>
        {ffNote && <p className="text-small text-secondary-foreground">{ffNote}</p>}
        {anyMissingAudio && <KeyNotSet keyName={SPEECH_KEY} feature="Spoken call audio (captions only)" />}
        {speechMissing && <KeyNotSet keyName={SPEECH_KEY} feature="Spoken answers (use the keypad)" />}
      </aside>

      <div className="order-1 flex h-[min(760px,calc(100dvh-32px))] w-full max-w-[380px] flex-col overflow-hidden rounded-[2.75rem] border-[10px] border-ink-900 bg-ink-900 text-white shadow-e3 lg:order-2">
        <div className="flex justify-between px-7 pt-3 text-caption text-ink-300" dir="ltr">
          <span>{clock}</span>
          <span>{phone?.phoneMasked ?? ''}</span>
        </div>

        <div className="flex flex-1 flex-col px-5 py-4">
          {state.kind === 'loading' && <p className="m-auto text-ink-300">Starting…</p>}
          {state.kind === 'error' && <p className="m-auto text-center text-emergency-border">{state.message}</p>}

          {(state.kind === 'idle' || state.kind === 'ended') && (
            <div className="m-auto flex flex-col items-center gap-2 text-center">
              {state.kind === 'ended' ? <PhoneOff aria-hidden className="size-12 text-ink-300" /> : <Smartphone aria-hidden className="size-12 text-ink-300" strokeWidth={1.5} />}
              <p className="text-title">{state.kind === 'ended' ? 'Call ended' : `Hi ${phone?.firstName ?? ''}`}</p>
              {state.kind === 'ended' && callStart ? (
                <p className="text-small tabular-nums text-ink-300">
                  <bdi dir="ltr">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</bdi>
                </p>
              ) : (
                <p className="text-small text-ink-300">No calls right now</p>
              )}
            </div>
          )}

          {state.kind === 'ringing' && (
            <div className="flex flex-1 flex-col items-center justify-between py-8">
              <div className="flex flex-col items-center gap-2 text-center">
                <p className="text-small text-ink-300">Incoming call</p>
                <span className="mt-2 flex size-24 items-center justify-center rounded-full bg-brand-600 motion-safe:animate-pulse">
                  <Monogram size={56} />
                </span>
                <p className="mt-3 text-h2 font-semibold">Nuskha Health</p>
                <p className="text-small text-ink-300">Govt. teleconsultation helpline</p>
                <AiChip />
              </div>
              <div className="flex w-full justify-around">
                <CallButton tone="decline" label="Decline" onClick={() => void decline(state.callId)} />
                <CallButton tone="answer" label="Answer" onClick={() => void answer(state.callId)} />
              </div>
            </div>
          )}

          {state.kind === 'incall' && (
            <div className="flex flex-1 flex-col gap-3">
              <div className="flex flex-col items-center gap-1 text-center">
                <p className="text-title font-semibold">Nuskha Health</p>
                <p className="text-small tabular-nums text-ink-300">
                  <bdi dir="ltr">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</bdi> · {state.turn.type.replace(/_/g, ' ').toLowerCase()}
                </p>
                <AiChip />
              </div>
              <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto rounded-2xl bg-ink-700/40 p-4" aria-live="polite">
                <p className="flex items-center gap-1.5 text-caption font-medium text-ink-300">
                  {gather ? (
                    <>
                      <Mic aria-hidden className="size-3.5" /> Your turn to answer
                    </>
                  ) : (
                    <>
                      <Volume2 aria-hidden className="size-3.5" /> Assistant speaking ({state.index + 1}/{state.turn.say.length})
                    </>
                  )}
                </p>
                {current && (
                  <>
                    <p className="text-h3 leading-snug" {...capAttrs}>
                      {current.text}
                    </p>
                    {current.textEn && current.textEn !== current.text && (
                      <p lang="en" className="text-caption text-ink-300">
                        {current.textEn}
                      </p>
                    )}
                  </>
                )}
                {lastHeard && (
                  <p className="mt-auto border-t border-ink-700 pt-2 text-caption text-ink-300">
                    You said: “{lastHeard.transcript}” · {lastHeard.outcome.toLowerCase()}
                  </p>
                )}
              </div>

              {gather && (
                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-3 gap-2" dir="ltr">
                    {KEYS.map((k) => (
                      <button key={k} onClick={() => void press(k)} className="h-11 rounded-full bg-ink-700 text-h3 tabular-nums active:bg-ink-500">
                        {k}
                      </button>
                    ))}
                  </div>
                  {!speechMissing && (
                    <button
                      onClick={() => void (recording ? stopTalk() : startTalk())}
                      aria-pressed={recording}
                      className={`flex w-full items-center justify-center gap-2 rounded-full py-3 text-body font-semibold ${recording ? 'bg-emergency' : 'bg-brand-600'}`}
                    >
                      {recording ? <Square aria-hidden className="size-4 fill-current" /> : <Mic aria-hidden className="size-5" />}
                      {recording ? 'Listening… tap to send' : 'Tap to speak'}
                    </button>
                  )}
                  {gather.expect === 'TEACHBACK' && <p className="text-center text-caption text-ink-300">Answer in your own words.</p>}
                </div>
              )}

              <div className="flex items-center justify-around pt-1">
                <RoundToggle on={muted} onClick={() => setMuted((m) => !m)} label={muted ? 'Unmute' : 'Mute'} icon={muted ? <MicOff className="size-5" /> : <Mic className="size-5" />} />
                <CallButton tone="decline" label="End call" onClick={() => setState({ kind: 'ended' })} />
                <RoundToggle on={speaker} onClick={() => setSpeaker((s) => !s)} label="Speaker" icon={<Volume2 className="size-5" />} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function AiChip() {
  return (
    <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-ai-border/40 bg-ai/30 px-2.5 py-0.5 text-caption font-medium text-white">
      <Sparkles aria-hidden className="size-3" /> AI assistant (automated call)
    </span>
  );
}

function CallButton({ tone, label, onClick }: { tone: 'answer' | 'decline'; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-1.5 text-caption" aria-label={label}>
      <span className={`flex size-16 items-center justify-center rounded-full ${tone === 'answer' ? 'bg-success' : 'bg-emergency'}`}>
        {tone === 'answer' ? <Phone aria-hidden className="size-7 fill-current" /> : <PhoneOff aria-hidden className="size-7" />}
      </span>
      {label}
    </button>
  );
}

function RoundToggle({ on, onClick, label, icon }: { on: boolean; onClick: () => void; label: string; icon: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={on} className="flex flex-col items-center gap-1.5 text-caption" aria-label={label}>
      <span className={`flex size-12 items-center justify-center rounded-full ${on ? 'bg-white text-ink-900' : 'bg-ink-700'}`}>{icon}</span>
      {label}
    </button>
  );
}
