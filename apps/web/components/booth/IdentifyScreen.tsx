'use client';
// Patient details. The patient enters an ABHA number (14 digits) or mobile number (10 digits); their
// record is fetched and shown ("Is this you?": name, age, sex, long-term illnesses, medicines,
// allergies) and linked only after they confirm (R6). A mobile number with no record starts a new
// registration: name → age → sex (required, pictograms) → for whom → summary (R6 read-back).
// The ID and age can also be spoken (digits parsed server-side) and are shown for confirmation (R6).
// Back walks through the sub-steps. Name is typed by the helper (voice name entry is a later phase).
import { useEffect, useState } from 'react';
import { Check, FlaskConical, Pencil, RotateCcw, User, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Female, Male, OtherSex } from '@/components/shared/pictograms';
import { Bdi } from '@/components/shared/text';
import { lookupPatient, postIdentify, postVoiceDigits, type FoundPatient } from './api';
import { useBoothI18n } from './i18n-context';
import { useBack, useSpeakOnce } from './kiosk/KioskContext';
import { ChoiceTile, Keypad, OperatorError, Prompt } from './kiosk/parts';
import { VoiceOrb } from './kiosk/VoiceOrb';

type Step = 'id' | 'found' | 'name' | 'age' | 'sex' | 'forWhom' | 'confirm';
/** Where Back goes from each step. */
const PREV: Record<Step, Step | null> = { id: null, found: 'id', name: 'id', age: 'name', sex: 'age', forWhom: 'sex', confirm: 'forWhom' };
type Sex = 'MALE' | 'FEMALE' | 'OTHER';
const ABHA_LEN = 14;
const PHONE_LEN = 10;

/** 91000000000001 → 91-0000-0000-0001 (how ABHA numbers are printed); anything else as typed. */
/** Demo mode only: seeded patients, one tap to fill in and look up (see packages/db seed). */
const DEMO_IDS = [
  { id: '91000000000001', label: 'Shubham · ABHA' },
  { id: '91000000000002', label: 'Lakshmi · ABHA' },
  { id: '91000000000003', label: 'Ravi · ABHA' },
  { id: '9000000001', label: 'Shubham · mobile' },
] as const;

function formatId(digits: string): string {
  if (digits.length <= PHONE_LEN) return digits;
  return [digits.slice(0, 2), digits.slice(2, 6), digits.slice(6, 10), digits.slice(10, 14)].filter(Boolean).join('-');
}

export function IdentifyScreen({ sessionId, onDone }: { sessionId: string; onDone: () => void }) {
  const { t } = useBoothI18n();
  const [step, setStep] = useState<Step>('id');
  const [returnToSummary, setReturnToSummary] = useState(false);
  const [idDigits, setIdDigits] = useState('');
  const [found, setFound] = useState<FoundPatient | null>(null);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState<Sex | null>(null);
  const [forWhom, setForWhom] = useState<'SELF' | 'FAMILY' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** A normal message for the patient (not found, too short, not heard): calm, in their language. */
  const [notice, setNotice] = useState<string | null>(null);
  const [choices, setChoices] = useState<FoundPatient[] | null>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);

  useEffect(() => {
    fetch('/api/config')
      .then((r) => r.json())
      .then((c: { demoMode?: boolean }) => setDemoMode(!!c.demoMode))
      .catch(() => {});
  }, []);

  const prompts: Record<Step, [string, string]> = {
    id: [t('booth.identify.idPrompt'), "Patient's ABHA number (14 digits) or mobile number (10 digits)"],
    found: [t('booth.identify.foundTitle'), 'Details found: check them with the patient'],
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
    setNotice(null);
    setHeard(null);
    if (returnToSummary && s !== 'confirm') {
      setStep('confirm');
      setReturnToSummary(false);
      return;
    }
    setStep(s);
  };
  const prev = PREV[step];
  useBack(choices ? () => setChoices(null) : prev ? () => go(prev) : null);

  const err = (r: { ok: false } & ({ keyNotSet: { key: string } } | { error: string })) =>
    setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);

  async function voiceDigits(blob: Blob) {
    setBusy(true);
    setError(null);
    setNotice(null);
    setHeard(null);
    const r = await postVoiceDigits(sessionId, blob);
    setBusy(false);
    if (!r.ok) return err(r);
    setHeard(r.data.transcript);
    if (!r.data.digits) return setNotice(t('booth.identify.digitsNotHeard'));
    if (step === 'id') setIdDigits(r.data.digits.slice(0, ABHA_LEN));
    else if (step === 'age') setAge(r.data.digits.slice(0, 3));
  }

  /** Fetch the record for the ABHA number or mobile number; a new mobile number starts registration. */
  async function submitId(digits = idDigits) {
    const abha = digits.length === ABHA_LEN;
    if (!abha && digits.length !== PHONE_LEN) return setNotice(t('booth.identify.idTooShort'));
    setBusy(true);
    setError(null);
    setNotice(null);
    const r = await lookupPatient(sessionId, abha ? { abha: digits } : { phone: digits });
    setBusy(false);
    if (!r.ok) return err(r);
    const list = r.data.patients;
    if (list.length > 1) return setChoices(list);
    if (list.length === 1) {
      setFound(list[0]!);
      return go('found');
    }
    if (abha) return setNotice(t('booth.identify.abhaNotFound'));
    setPhone(digits);
    go('name');
  }

  function showFound(p: FoundPatient) {
    setChoices(null);
    setFound(p);
    go('found');
  }

  /** The patient confirmed the fetched details: link them and move on. */
  async function confirmFound() {
    if (!found) return;
    setBusy(true);
    const r = await postIdentify(sessionId, { patientId: found.id, forWhom: 'SELF' });
    setBusy(false);
    if (!r.ok) return err(r);
    onDone();
  }

  function enterAgain() {
    setFound(null);
    setIdDigits('');
    go('id');
  }

  async function submitAll() {
    if (!sex) return setStep('sex');
    setBusy(true);
    setError(null);
    setNotice(null);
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

  // Shown right under the number box (where the patient is looking), not below the keypad.
  const noticeBox = notice ? (
    <p role="status" className="max-w-2xl rounded-lg border border-priority-border bg-priority-bg px-5 py-3 text-center text-title font-semibold">
      {notice}
    </p>
  ) : null;

  const sexLabel = (s: Sex) => t(`booth.identify.${s === 'MALE' ? 'male' : s === 'FEMALE' ? 'female' : 'other'}`);

  let content: React.ReactNode;
  if (choices) {
    content = (
      <div className="grid w-full max-w-3xl gap-3">
        {choices.map((c) => (
          <Button key={c.id} size="kiosk" variant="secondary" onClick={() => showFound(c)} disabled={busy}>
            <span lang="en">{c.name}</span> · <Bdi>{c.age}</Bdi> · {sexLabel(c.sex)}
          </Button>
        ))}
      </div>
    );
  } else if (step === 'found' && found) {
    const list = (items: string[]) =>
      items.length ? (
        <span className="flex flex-wrap gap-2">
          {items.map((x) => (
            <span key={x} lang="en" className="rounded-full bg-primary-subtle px-3 py-1 text-body font-semibold">
              {x}
            </span>
          ))}
        </span>
      ) : (
        <span className="text-body font-normal text-secondary-foreground">{t('booth.identify.noneRecorded')}</span>
      );
    const rows: [string, React.ReactNode][] = [
      [t('booth.identify.name'), <span key="n" lang="en">{found.name}</span>],
      [t('booth.identify.age'), <Bdi key="a">{found.age}</Bdi>],
      [t('booth.identify.sex'), sexLabel(found.sex)],
      ...(found.village ? [[t('booth.identify.village'), <span key="v" lang="en">{found.village}</span>] as [string, React.ReactNode]] : []),
      ...(found.abhaId ? [[t('booth.identify.abha'), <Bdi key="h">{formatId(found.abhaId)}</Bdi>] as [string, React.ReactNode]] : []),
      [t('booth.identify.conditions'), list(found.conditions)],
      [t('booth.identify.medicines'), list(found.medicines)],
      ...(found.allergies.length ? [[t('booth.identify.allergies'), list(found.allergies)] as [string, React.ReactNode]] : []),
    ];
    content = (
      <div className="flex w-full max-w-3xl flex-col gap-4">
        <dl className="divide-y divide-border rounded-xl border border-border bg-card">
          {rows.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:gap-4">
              <dt className="shrink-0 text-body text-secondary-foreground sm:w-48">{label}</dt>
              <dd className="flex-1 text-h3 font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button size="kiosk" onClick={() => void confirmFound()} loading={busy}>
            <Check aria-hidden strokeWidth={3} />
            {t('booth.identify.thisIsMe')}
          </Button>
          <Button size="kiosk" variant="secondary" onClick={enterAgain} disabled={busy}>
            <RotateCcw aria-hidden />
            {t('booth.identify.notMe')}
          </Button>
        </div>
      </div>
    );
  } else if (step === 'id' || step === 'age') {
    const isId = step === 'id';
    const value = isId ? idDigits : age;
    const set = isId ? setIdDigits : setAge;
    const max = isId ? ABHA_LEN : 3;
    content = (
      <div className="flex w-full flex-col items-center gap-5">
        <output dir="ltr" className="flex h-20 w-full max-w-md items-center justify-center rounded-xl border-2 border-input bg-card text-display font-semibold tabular-nums tracking-wider">
          {(isId ? formatId(value) : value) || <span className="text-ink-300">—</span>}
        </output>
        {notice ? noticeBox : isId && <p className="text-body text-secondary-foreground">{t('booth.identify.idHint')}</p>}
        {isId && demoMode && (
          <div lang="en" className="flex flex-wrap items-center justify-center gap-2 rounded-lg border border-dashed border-priority-border bg-priority-bg px-3 py-2">
            <span className="inline-flex items-center gap-1 text-small font-semibold text-priority">
              <FlaskConical aria-hidden className="size-4" />
              Demo
            </span>
            {DEMO_IDS.map((d) => (
              <Button
                key={d.id}
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setIdDigits(d.id);
                  void submitId(d.id);
                }}
              >
                {d.label} <bdi dir="ltr">{formatId(d.id)}</bdi>
              </Button>
            ))}
          </div>
        )}
        <VoiceOrb onAudio={(b) => void voiceDigits(b)} busy={busy} size="md" digits />
        {heard && (
          <p lang="en" dir="ltr" className="text-small text-secondary-foreground">
            Heard: &ldquo;{heard.slice(0, 80)}&rdquo;
          </p>
        )}
        <Keypad
          onDigit={(d) => {
            setNotice(null);
            if (value.length < max) set(value + d);
          }}
          onBackspace={() => {
            setNotice(null);
            set(value.slice(0, -1));
          }}
          onConfirm={isId ? () => void submitId() : () => go('sex')}
          confirmDisabled={busy || (isId ? idDigits.length !== PHONE_LEN && idDigits.length !== ABHA_LEN : !age || Number(age) > 120)}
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
      [t('booth.identify.phone'), <Bdi key="p">{phone}</Bdi>, 'id'],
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
      {notice && step !== 'id' && step !== 'age' && noticeBox}
      {error && <OperatorError>{error}</OperatorError>}
    </div>
  );
}
