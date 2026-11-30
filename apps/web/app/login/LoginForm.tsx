'use client';
// Login (spec §6.1): Patient (phone → one-time code → who is this for) and Staff (email + password).
// Demo accounts live in a demo-only drawer, never styled as part of the product.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Smartphone, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { DemoDrawer } from '@/components/shared/DemoDrawer';
import { Callout } from '@/components/shared/status';
import { fetchJson } from '@/lib/fetchJson';
import { nextFor } from './next-for';

type LoginOk = { ok: true; home: string };
type Choices = { choices: { id: string; name: string; age: number }[] };

const ERRORS: Record<string, string> = {
  INVALID_CREDENTIALS: 'Wrong email or password.',
  INVALID_OTP: 'That code is not right. Check the SMS and try again.',
  NO_PATIENT: 'No patient is registered with this phone number. Visit a health centre first.',
  OTP_NOT_CONFIGURED: 'Patient login is only available in demo mode.',
  INVALID_INPUT: 'Please check the details you entered.',
};

const DEMO_STAFF = [
  ['operator@nuskha.dev', 'Booth operator'],
  ['dr.rao@nuskha.dev', 'Doctor (General Medicine)'],
  ['dr.mehta@nuskha.dev', 'Doctor (Cardiology, on call)'],
  ['gov@nuskha.dev', 'Health administrator'],
  ['dso@nuskha.dev', 'Surveillance officer'],
] as const;

/** Only allow same-site relative redirects. */
function safeNext(next: string | null): string | null {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null;
}


export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const denied = params.get('denied') === '1';

  const [tab, setTab] = useState<'patient' | 'staff'>(next && !next.startsWith('/patient') ? 'staff' : 'patient');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [otpStep, setOtpStep] = useState(false);
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [resendIn, setResendIn] = useState(0);
  const [choices, setChoices] = useState<Choices['choices'] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    fetch('/api/config')
      .then((r) => r.json())
      .then((c: { demoMode?: boolean }) => setDemoMode(!!c.demoMode))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [resendIn]);

  function done(home: string) {
    router.push(nextFor(next, home));
    router.refresh();
  }

  async function loginStaff(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await fetchJson<LoginOk>('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
    setBusy(false);
    if (r.ok) return done(r.data.home);
    setError('error' in r ? (ERRORS[r.error] ?? 'Login failed.') : 'Login failed.');
  }

  function sendOtp(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{10}$/.test(phone)) return setError('Enter your 10-digit mobile number.');
    setOtpStep(true);
    setResendIn(30);
    setTimeout(() => boxes.current[0]?.focus(), 50);
  }

  async function loginPatient(e: FormEvent | null, patientId?: string) {
    e?.preventDefault();
    const code = otp.join('');
    if (code.length !== 6) return setError('Enter the 6-digit code.');
    setBusy(true);
    setError(null);
    const r = await fetchJson<LoginOk | Choices>('/api/auth/patient-login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone, otp: code, ...(patientId ? { patientId } : {}) }),
    });
    setBusy(false);
    if (r.ok) {
      if ('choices' in r.data) return setChoices(r.data.choices);
      return done(r.data.home);
    }
    setError('error' in r ? (ERRORS[r.error] ?? 'Login failed.') : 'Login failed.');
  }

  function setDigit(i: number, v: string) {
    const d = v.replace(/\D/g, '');
    if (d.length > 1) {
      const all = d.slice(0, 6).split('');
      setOtp([...all, ...Array(6 - all.length).fill('')]);
      boxes.current[Math.min(5, all.length)]?.focus();
      return;
    }
    const copy = [...otp];
    copy[i] = d;
    setOtp(copy);
    if (d && i < 5) boxes.current[i + 1]?.focus();
  }

  return (
    <div className="flex flex-col gap-5">
      {denied && <Callout tone="warning">Your account can&apos;t open that page. Log in with a different account.</Callout>}

      <Tabs value={tab} onValueChange={(v) => { setTab(v as 'patient' | 'staff'); setError(null); }}>
        <TabsList className="w-full">
          <TabsTrigger value="patient" className="flex-1 justify-center">
            <Smartphone aria-hidden /> Patient
          </TabsTrigger>
          <TabsTrigger value="staff" className="flex-1 justify-center">
            <UserRound aria-hidden /> Staff
          </TabsTrigger>
        </TabsList>

        <TabsContent value="patient" className="pt-5">
          {choices ? (
            <div className="flex flex-col gap-3">
              <p className="text-title font-semibold">Who is this for?</p>
              {choices.map((c) => (
                <Button key={c.id} variant="secondary" size="lg" className="justify-start" disabled={busy} onClick={() => void loginPatient(null, c.id)}>
                  <UserRound aria-hidden /> {c.name} <span className="text-muted-foreground">({c.age})</span>
                </Button>
              ))}
              <Button variant="ghost" className="self-start" onClick={() => setChoices(null)}>
                <ArrowLeft aria-hidden className="rtl:rotate-180" /> Back
              </Button>
            </div>
          ) : !otpStep ? (
            <form onSubmit={sendOtp} className="flex flex-col gap-4">
              <Field id="phone" label="Mobile number" hint="The number you gave at the health centre.">
                <Input inputMode="numeric" autoComplete="tel-national" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} className="text-h3 tracking-wider" dir="ltr" />
              </Field>
              <Button type="submit" size="lg">
                Send code
              </Button>
            </form>
          ) : (
            <form onSubmit={(e) => void loginPatient(e)} className="flex flex-col gap-4">
              <p className="text-body">
                Enter the 6-digit code sent to <bdi dir="ltr" className="font-semibold">••••••{phone.slice(-4)}</bdi>
              </p>
              <div className="flex justify-between gap-2" dir="ltr" role="group" aria-label="One-time code">
                {otp.map((d, i) => (
                  <input
                    key={i}
                    ref={(el) => {
                      boxes.current[i] = el;
                    }}
                    value={d}
                    inputMode="numeric"
                    autoComplete={i === 0 ? 'one-time-code' : 'off'}
                    aria-label={`Digit ${i + 1}`}
                    maxLength={6}
                    onChange={(e) => setDigit(i, e.target.value)}
                    onKeyDown={(e) => e.key === 'Backspace' && !otp[i] && i > 0 && boxes.current[i - 1]?.focus()}
                    className="size-12 rounded-md border border-input bg-card text-center text-h3 font-semibold tabular-nums sm:size-14"
                  />
                ))}
              </div>
              <Button type="submit" size="lg" loading={busy}>
                Log in
              </Button>
              <div className="flex flex-wrap items-center justify-between gap-2 text-small">
                <Button type="button" variant="ghost" size="sm" onClick={() => { setOtpStep(false); setOtp(['', '', '', '', '', '']); }}>
                  <ArrowLeft aria-hidden className="rtl:rotate-180" /> Change number
                </Button>
                <Button type="button" variant="link" size="sm" disabled={resendIn > 0} onClick={() => setResendIn(30)}>
                  {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
                </Button>
              </div>
            </form>
          )}
        </TabsContent>

        <TabsContent value="staff" className="pt-5">
          <form onSubmit={loginStaff} className="flex flex-col gap-4">
            <Field id="email" label="Email">
              <Input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required dir="ltr" />
            </Field>
            <Field id="password" label="Password">
              <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required dir="ltr" />
            </Field>
            <Button type="submit" size="lg" loading={busy}>
              Log in
            </Button>
          </form>
        </TabsContent>
      </Tabs>

      {error && <Callout tone="critical">{error}</Callout>}

      <DemoDrawer demo={demoMode} title="Demo accounts">
        <p className="text-small font-semibold">Staff (password demo1234)</p>
        {DEMO_STAFF.map(([e, label]) => (
          <Button
            key={e}
            variant="secondary"
            className="h-auto justify-start py-2 text-start"
            onClick={() => {
              setTab('staff');
              setEmail(e);
              setPassword('demo1234');
            }}
          >
            <span className="flex flex-col items-start">
              <span className="font-mono text-small">{e}</span>
              <span className="text-caption text-muted-foreground">{label}</span>
            </span>
          </Button>
        ))}
        <p className="mt-2 text-small font-semibold">Patients (code 123456)</p>
        {(
          [
            ['9000000001', 'Shubham (Telugu)'],
            ['9000000002', 'Lakshmi (Telugu)'],
          ] as const
        ).map(([p, l]) => (
          <Button
            key={p}
            variant="secondary"
            className="justify-start"
            onClick={() => {
              setTab('patient');
              setPhone(p);
              setOtpStep(true);
              setOtp('123456'.split(''));
            }}
          >
            {l} · <bdi dir="ltr">{p}</bdi>
          </Button>
        ))}
      </DemoDrawer>
    </div>
  );
}
