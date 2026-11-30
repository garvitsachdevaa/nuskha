'use client';
// Patient details: phone → name → age → sex (required, pictograms) → for whom → summary (R6 read-back).
// Phone and age can also be spoken (digits parsed server-side) and are shown for confirmation (R6).
// Back walks through the sub-steps. Name is typed by the helper (voice name entry is a later phase).
import { useState } from 'react';
import { Check, Pencil, User, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Female, Male, OtherSex } from '@/components/shared/pictograms';
import { Bdi } from '@/components/shared/text';
import { postIdentify, postVoiceDigits } from './api';
import { useBoothI18n } from './i18n-context';
import { useBack, useSpeakOnce } from './kiosk/KioskContext';
import { ChoiceTile, Keypad, OperatorError, Prompt } from './kiosk/parts';
import { VoiceOrb } from './kiosk/VoiceOrb';

type Step = 'phone' | 'name' | 'age' | 'sex' | 'forWhom' | 'confirm';
const ORDER: Step[] = ['phone', 'name', 'age', 'sex', 'forWhom', 'confirm'];
type Sex = 'MALE' | 'FEMALE' | 'OTHER';

export function IdentifyScreen({ sessionId, onDone }: { sessionId: string; onDone: () => void }) {
  const { t } = useBoothI18n();
  const [step, setStep] = useState<Step>('phone');
  const [returnToSummary, setReturnToSummary] = useState(false);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState<Sex | null>(null);
  const [forWhom, setForWhom] = useState<'SELF' | 'FAMILY' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<{ id: string; name: string; age: number }[] | null>(null);
  const [heard, setHeard] = useState<string | null>(null);

  const prompts: Record<Step, [string, string]> = {
    phone: [t('booth.identify.phonePrompt'), "Patient's phone number"],
    name: [t('booth.identify.namePrompt'), "Patient's name (helper types)"],
    age: [t('booth.identify.agePrompt'), 'Age in years'],
    sex: [t('booth.identify.sexPrompt'), 'Sex (required)'],
    forWhom: [t('booth.identify.forWhomPrompt'), 'Visiting for self or a family member?'],
    confirm: [t('booth.identify.summaryTitle'), 'Read the details back to the patient'],
  };
  const [prompt, english] = choices ? [t('booth.identify.pickPatient'), 'Several patients use this phone: pick one'] : prompts[step];
  useSpeakOnce(prompt);

  const go = (s: Step) => {
    setError(null);
    setHeard(null);
    if (returnToSummary && s !== 'confirm') {
      setStep('confirm');
      setReturnToSummary(false);
      return;
    }
    setStep(s);
  };
  const idx = ORDER.indexOf(step);
  useBack(choices ? () => setChoices(null) : idx > 0 ? () => setStep(ORDER[idx - 1]!) : null);

  const err = (r: { ok: false } & ({ keyNotSet: { key: string } } | { error: string })) =>
    setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);

  async function voiceDigits(blob: Blob) {
    setBusy(true);
    setError(null);
    setHeard(null);
    const r = await postVoiceDigits(sessionId, blob);
    setBusy(false);
    if (!r.ok) return err(r);
    setHeard(r.data.transcript);
    if (!r.data.digits) return setError(t('booth.identify.digitsNotHeard'));
    if (step === 'phone') setPhone(r.data.digits.slice(0, 10));
    else if (step === 'age') setAge(r.data.digits.slice(0, 3));
  }

  async function submitPhone() {
    if (phone.length < 10) return setError(t('booth.identify.phoneTooShort'));
    setBusy(true);
    setError(null);
    const r = await postIdentify(sessionId, { phone });
    setBusy(false);
    if (!r.ok) return err(r);
    if ('choices' in r.data) return setChoices(r.data.choices);
    if ('patientId' in r.data) return onDone();
    go('name');
  }

  async function pickExisting(patientId: string) {
    setBusy(true);
    const r = await postIdentify(sessionId, { phone, patientId, forWhom: forWhom ?? 'SELF' });
    setBusy(false);
    if (!r.ok) return err(r);
    onDone();
  }

  async function submitAll() {
    if (!sex) return setStep('sex');
    setBusy(true);
    setError(null);
    const parsedAge = Number(age);
    const r = await postIdentify(sessionId, {
      phone,
      name: name.trim(),
      age: Number.isFinite(parsedAge) ? parsedAge : undefined,
      sex,
      forWhom: forWhom ?? 'SELF',
      confirmed: true,
    });
    setBusy(false);
    if (!r.ok) return err(r);
    if ('patientId' in r.data) onDone();
  }

  const sexLabel = (s: Sex) => t(`booth.identify.${s === 'MALE' ? 'male' : s === 'FEMALE' ? 'female' : 'other'}`);

  let content: React.ReactNode;
  if (choices) {
    content = (
      <div className="grid w-full max-w-3xl gap-3">
        {choices.map((c) => (
          <Button key={c.id} size="kiosk" variant="secondary" onClick={() => void pickExisting(c.id)} disabled={busy}>
            <span lang="en">{c.name}</span> · <Bdi>{c.age}</Bdi>
          </Button>
        ))}
      </div>
    );
  } else if (step === 'phone' || step === 'age') {
    const value = step === 'phone' ? phone : age;
    const set = step === 'phone' ? setPhone : setAge;
    const max = step === 'phone' ? 10 : 3;
    content = (
      <div className="flex w-full flex-col items-center gap-5">
        <output dir="ltr" className="flex h-20 w-full max-w-md items-center justify-center rounded-xl border-2 border-input bg-card text-display font-semibold tabular-nums tracking-wider">
          {value || <span className="text-ink-300">—</span>}
        </output>
        <VoiceOrb onAudio={(b) => void voiceDigits(b)} busy={busy} size="md" />
        {heard && (
          <p lang="en" dir="ltr" className="text-small text-secondary-foreground">
            Heard: &ldquo;{heard.slice(0, 80)}&rdquo;
          </p>
        )}
        <Keypad
          onDigit={(d) => value.length < max && set(value + d)}
          onBackspace={() => set(value.slice(0, -1))}
          onConfirm={step === 'phone' ? () => void submitPhone() : () => go('sex')}
          confirmDisabled={busy || (step === 'phone' ? phone.length < 10 : !age || Number(age) > 120)}
        />
      </div>
    );
  } else if (step === 'name') {
    content = (
      <div className="flex w-full max-w-2xl flex-col items-center gap-4">
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && name.trim() && go('age')}
          aria-label="Patient name"
          className="h-20 w-full rounded-xl border-2 border-input bg-card px-6 text-h1 font-semibold"
        />
        <p className="text-body text-secondary-foreground">{t('booth.identify.nameHint')}</p>
        <Button size="kiosk" className="w-full max-w-md" onClick={() => go('age')} disabled={!name.trim()}>
          <Check aria-hidden strokeWidth={3} />
          {t('booth.confirm.yes')}
        </Button>
      </div>
    );
  } else if (step === 'sex') {
    content = (
      <div className="grid w-full max-w-4xl grid-cols-3 gap-4">
        {(
          [
            ['MALE', Male, 'Man'],
            ['FEMALE', Female, 'Woman'],
            ['OTHER', OtherSex, 'Other'],
          ] as const
        ).map(([s, Icon, en]) => (
          <ChoiceTile
            key={s}
            selected={sex === s}
            onClick={() => {
              setSex(s);
              go('forWhom');
            }}
            icon={<Icon title={en} size={72} />}
            label={sexLabel(s)}
            english={en}
          />
        ))}
      </div>
    );
  } else if (step === 'forWhom') {
    content = (
      <div className="grid w-full max-w-3xl grid-cols-2 gap-4">
        <ChoiceTile selected={forWhom === 'SELF'} onClick={() => { setForWhom('SELF'); go('confirm'); }} icon={<User className="size-16" aria-hidden />} label={t('booth.identify.forSelf')} english="For me" />
        <ChoiceTile selected={forWhom === 'FAMILY'} onClick={() => { setForWhom('FAMILY'); go('confirm'); }} icon={<Users className="size-16" aria-hidden />} label={t('booth.identify.forFamily')} english="For a family member" />
      </div>
    );
  } else {
    const rows: [string, React.ReactNode, Step][] = [
      [t('booth.identify.phone'), <Bdi key="p">{phone}</Bdi>, 'phone'],
      [t('booth.identify.name'), <span key="n" lang="en">{name}</span>, 'name'],
      [t('booth.identify.age'), <Bdi key="a">{age}</Bdi>, 'age'],
      [t('booth.identify.sex'), sex ? sexLabel(sex) : '—', 'sex'],
      [t('booth.identify.forWhom'), forWhom === 'FAMILY' ? t('booth.identify.forFamily') : t('booth.identify.forSelf'), 'forWhom'],
    ];
    content = (
      <div className="flex w-full max-w-3xl flex-col gap-4">
        <dl className="divide-y divide-border rounded-xl border border-border bg-card">
          {rows.map(([label, value, s]) => (
            <div key={s} className="flex items-center gap-4 px-5 py-3">
              <dt className="w-40 shrink-0 text-body text-secondary-foreground">{label}</dt>
              <dd className="flex-1 text-h3 font-semibold">{value}</dd>
              <Button
                variant="ghost"
                size="lg"
                onClick={() => {
                  setReturnToSummary(true);
                  setStep(s);
                }}
              >
                <Pencil aria-hidden />
                {t('booth.identify.change')}
              </Button>
            </div>
          ))}
        </dl>
        <Button size="kiosk" onClick={() => void submitAll()} loading={busy}>
          <Check aria-hidden strokeWidth={3} />
          {t('booth.identify.confirm')}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col items-center gap-6">
      <Prompt text={prompt} english={english} />
      {content}
      {error && <OperatorError>{error}</OperatorError>}
    </div>
  );
}
