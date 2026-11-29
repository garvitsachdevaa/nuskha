'use client';
import { useState } from 'react';
import { postIdentify, postVoiceDigits } from './api';
import { useBoothText } from './i18n-context';
import { usePushToTalk } from './usePushToTalk';
import { BigButton, BilingualPrompt } from './ui';

type Step = 'phone' | 'name' | 'age' | 'forWhom' | 'confirm';

export function IdentifyScreen({
  sessionId,
  onDone,
}: {
  sessionId: string;
  onDone: () => void;
}) {
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState<'MALE' | 'FEMALE' | 'OTHER' | null>(null);
  const [forWhom, setForWhom] = useState<'SELF' | 'FAMILY'>('SELF');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<{ id: string; name: string; age: number }[] | null>(null);

  const phonePrompt = useBoothText('booth.identify.phonePrompt');
  const namePrompt = useBoothText('booth.identify.namePrompt');
  const agePrompt = useBoothText('booth.identify.agePrompt');
  const forWhomPrompt = useBoothText('booth.identify.forWhomPrompt');
  const forSelf = useBoothText('booth.identify.forSelf');
  const forFamily = useBoothText('booth.identify.forFamily');
  const readback = useBoothText('booth.identify.readback', { value: `${name}, ${age}` });
  const tapYes = useBoothText('booth.tapYes');
  const tapNo = useBoothText('booth.tapNo');

  // Voice digits for phone/age — patient speaks, Sarvam STT, digit parsed, field filled.
  const [voiceTranscript, setVoiceTranscript] = useState<string | null>(null);
  const ptt = usePushToTalk({
    onAudio: async (blob) => {
      setBusy(true);
      setVoiceTranscript(null);
      const r = await postVoiceDigits(sessionId, blob);
      setBusy(false);
      if (!r.ok) {
        setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
        return;
      }
      setVoiceTranscript(r.data.transcript);
      if (!r.data.digits) {
        setError(`Could not understand digits — heard: "${r.data.transcript.slice(0, 60)}"`);
        return;
      }
      if (step === 'phone') {
        setPhone(r.data.digits.slice(0, 10));
      } else if (step === 'age') {
        setAge(r.data.digits.slice(0, 3));
      }
    },
  });

  function keyTap(d: string) {
    if (step === 'phone' && phone.length < 10) setPhone(phone + d);
    if (step === 'age' && age.length < 3) setAge(age + d);
  }
  function backspace() {
    if (step === 'phone') setPhone(phone.slice(0, -1));
    if (step === 'age') setAge(age.slice(0, -1));
  }

  async function submitPhone() {
    if (phone.length < 6) {
      setError('Phone number is too short');
      return;
    }
    setBusy(true);
    setError(null);
    const r = await postIdentify(sessionId, { phone });
    setBusy(false);
    if (!r.ok) {
      setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
      return;
    }
    if ('choices' in r.data) {
      setChoices(r.data.choices);
      return;
    }
    if ('patientId' in r.data) {
      onDone();
      return;
    }
    setStep('name');
  }

  async function pickExisting(patientId: string) {
    setBusy(true);
    const r = await postIdentify(sessionId, { phone, patientId, forWhom });
    setBusy(false);
    if (!r.ok) {
      setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
      return;
    }
    onDone();
  }

  async function submitAll() {
    setBusy(true);
    setError(null);
    const parsedAge = Number(age);
    const r = await postIdentify(sessionId, {
      phone,
      name,
      age: Number.isFinite(parsedAge) ? parsedAge : undefined,
      sex: sex ?? undefined,
      forWhom,
      confirmed: true,
    });
    setBusy(false);
    if (!r.ok) {
      setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
      return;
    }
    if ('patientId' in r.data) onDone();
  }

  if (choices) {
    return (
      <main className="mx-auto flex min-h-[80vh] w-full max-w-3xl flex-col items-center gap-8 p-8">
        <BilingualPrompt primary={namePrompt} english="Multiple patients on this phone — pick one" />
        <div className="grid w-full gap-4">
          {choices.map((c) => (
            <BigButton key={c.id} onClick={() => pickExisting(c.id)} variant="ghost" disabled={busy}>
              {c.name} · {c.age}
            </BigButton>
          ))}
        </div>
        {error ? <p className="text-lg text-red-600">{error}</p> : null}
      </main>
    );
  }

  if (step === 'phone') {
    return (
      <main className="mx-auto flex min-h-[80vh] w-full max-w-md flex-col items-center gap-6 p-8">
        <BilingualPrompt primary={phonePrompt} english="Patient's phone number" />
        <div className="w-full rounded-2xl border border-neutral-200 bg-white px-8 py-6 text-center font-mono text-5xl tracking-widest">
          {phone || '—'}
        </div>
        <button
          type="button"
          onClick={ptt.toggle}
          disabled={busy || ptt.status === 'starting' || ptt.status === 'stopping'}
          className={`w-full rounded-2xl px-6 py-4 text-xl font-semibold shadow focus:outline-none focus:ring-4 disabled:opacity-50 ${
            ptt.status === 'recording'
              ? 'bg-red-600 text-white animate-pulse ring-red-300'
              : 'bg-blue-600 text-white hover:bg-blue-700 ring-blue-300'
          }`}
        >
          {ptt.status === 'recording' ? '⏹ Stop and submit digits' : '🎤 Speak the number'}
        </button>
        {voiceTranscript ? (
          <p className="text-sm text-neutral-500">Heard: "{voiceTranscript}"</p>
        ) : null}
        <div className="grid w-full grid-cols-3 gap-3">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <BigButton key={d} onClick={() => keyTap(d)} variant="ghost">
              {d}
            </BigButton>
          ))}
          <BigButton onClick={backspace} variant="ghost">⌫</BigButton>
          <BigButton onClick={() => keyTap('0')} variant="ghost">0</BigButton>
          <BigButton onClick={submitPhone} variant="primary" disabled={busy || phone.length < 6}>
            ✓
          </BigButton>
        </div>
        {error ? <p className="text-lg text-red-600">{error}</p> : null}
      </main>
    );
  }

  if (step === 'name') {
    return (
      <main className="mx-auto flex min-h-[80vh] w-full max-w-lg flex-col items-center gap-8 p-8">
        <BilingualPrompt primary={namePrompt} english="Patient's name" />
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-2xl border border-neutral-300 px-6 py-5 text-3xl"
        />
        <BigButton onClick={() => setStep('age')} disabled={!name.trim()} variant="primary">
          →
        </BigButton>
      </main>
    );
  }

  if (step === 'age') {
    return (
      <main className="mx-auto flex min-h-[80vh] w-full max-w-md flex-col items-center gap-8 p-8">
        <BilingualPrompt primary={agePrompt} english="Age (years)" />
        <div className="w-full rounded-2xl border border-neutral-200 bg-white px-8 py-6 text-center font-mono text-5xl tracking-widest">
          {age || '—'}
        </div>
        <div className="grid w-full grid-cols-3 gap-3">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <BigButton key={d} onClick={() => keyTap(d)} variant="ghost">{d}</BigButton>
          ))}
          <BigButton onClick={backspace} variant="ghost">⌫</BigButton>
          <BigButton onClick={() => keyTap('0')} variant="ghost">0</BigButton>
          <BigButton onClick={() => setStep('forWhom')} variant="primary" disabled={!age}>→</BigButton>
        </div>
      </main>
    );
  }

  if (step === 'forWhom') {
    return (
      <main className="mx-auto flex min-h-[80vh] w-full max-w-3xl flex-col items-center gap-8 p-8">
        <BilingualPrompt primary={forWhomPrompt} english="For whom?" />
        <div className="grid w-full grid-cols-2 gap-6">
          <BigButton onClick={() => { setForWhom('SELF'); setStep('confirm'); }} variant="primary">
            {forSelf}
          </BigButton>
          <BigButton onClick={() => { setForWhom('FAMILY'); setStep('confirm'); }} variant="primary">
            {forFamily}
          </BigButton>
        </div>
        <div className="grid w-full grid-cols-3 gap-3">
          {(['MALE', 'FEMALE', 'OTHER'] as const).map((s) => (
            <BigButton key={s} onClick={() => setSex(s)} variant={sex === s ? 'primary' : 'ghost'}>
              {s[0] + s.slice(1).toLowerCase()}
            </BigButton>
          ))}
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-[80vh] w-full max-w-2xl flex-col items-center gap-8 p-8">
      <BilingualPrompt
        primary={readback}
        english={`${name} · ${age} · ${sex ?? 'OTHER'} · ${forWhom} · ${phone}`}
      />
      <div className="grid w-full grid-cols-2 gap-6">
        <BigButton onClick={submitAll} variant="yes" disabled={busy}>
          {tapYes}
        </BigButton>
        <BigButton onClick={() => setStep('name')} variant="no" disabled={busy}>
          {tapNo}
        </BigButton>
      </div>
      {error ? <p className="text-lg text-red-600">{error}</p> : null}
    </main>
  );
}
