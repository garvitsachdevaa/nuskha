'use client';
// Login (spec §6.1). One form per part of the service, chosen by the page being opened:
//   patient          → phone → one-time code → who is this for
//   doctor/gov/booth → email + password; the server refuses accounts from another part (WRONG_AREA)
//   none (e.g. /rx)  → email + password, any staff
// Demo mode only: a clearly marked "Demo accounts" box lists the accounts that can log in here; one
// click logs in (no typing). It is styled as a demo aid, never as part of the product.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, FlaskConical, LogIn, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Callout } from '@/components/shared/status';
import { fetchJson } from '@/lib/fetchJson';
import { nextFor, type LoginArea } from './next-for';

type LoginOk = { ok: true; home: string };
type Choices = { choices: { id: string; name: string; age: number }[] };
type StaffArea = Exclude<LoginArea, 'patient'>;

const ERRORS: Record<string, string> = {
  INVALID_CREDENTIALS: 'Wrong email or password.',
  INVALID_OTP: 'That code is not right. Check the SMS and try again.',
  NO_PATIENT: 'No patient is registered with this phone number. Visit a health centre first.',
  OTP_NOT_CONFIGURED: 'Patient login is only available in demo mode.',
  INVALID_INPUT: 'Please check the details you entered.',
};

/** Said when an account from another part of the service tries to log in here. */
const WRONG_AREA: Record<StaffArea, string> = {
  doctor: 'This login is only for doctors.',
  gov: 'This login is only for government health officials.',
  booth: 'This login is only for health centre staff.',
};

/** Who each kind of account is, in the note shown when you're logged in as someone else. */
const ACCOUNT_KIND: Record<string, string> = {
  OPERATOR: 'health centre staff',
  DOCTOR: 'a doctor',
  GOV_ADMIN: 'a government official',
  SURVEILLANCE_OFFICER: 'a government official',
  PATIENT: 'a patient',
};
const NEEDED: Record<LoginArea, string> = {
  booth: 'a health centre staff account',
  doctor: 'a doctor account',
  gov: 'a government account',
  patient: 'your mobile number',
};

const DEMO_STAFF: { email: string; label: string; area: StaffArea }[] = [
  { email: 'operator@nuskha.dev', label: 'Booth operator · AAM Kothapalli', area: 'booth' },
  { email: 'operator.nalgonda@nuskha.dev', label: 'Booth operator · Jan Aushadhi Nalgonda', area: 'booth' },
  { email: 'operator.miryalaguda@nuskha.dev', label: 'Booth operator · AAM Miryalaguda', area: 'booth' },
  { email: 'operator.chivvemla@nuskha.dev', label: 'Booth operator · AAM Chivvemla', area: 'booth' },
  { email: 'operator.wyra@nuskha.dev', label: 'Booth operator · AAM Wyra', area: 'booth' },
  { email: 'dr.rao@nuskha.dev', label: 'Dr. A. Rao · General Medicine', area: 'doctor' },
  { email: 'dr.mehta@nuskha.dev', label: 'Dr. S. Mehta · Cardiology, on call', area: 'doctor' },
  { email: 'dr.sharma@nuskha.dev', label: 'Dr. P. Sharma · Paediatrics', area: 'doctor' },
  { email: 'dr.begum@nuskha.dev', label: 'Dr. N. Begum · Dermatology', area: 'doctor' },
  { email: 'dr.iyer@nuskha.dev', label: 'Dr. K. Iyer · Orthopaedics, off duty', area: 'doctor' },
  { email: 'dr.kumar@nuskha.dev', label: 'Dr. R. Kumar · not yet verified', area: 'doctor' },
  { email: 'gov@nuskha.dev', label: 'Health administrator', area: 'gov' },
  { email: 'dso@nuskha.dev', label: 'District surveillance officer', area: 'gov' },
];

const DEMO_PASSWORD = 'demo1234';
const DEMO_OTP = '123456';
const DEMO_PATIENTS = [
  ['9000000002', 'Lakshmi Devi · BP, 2 visits, reminders'],
  ['9000000003', 'Ravi Kumar · diabetes, 2 visits, report'],
  ['9000000001', 'Shubham Reddy · no visits yet'],
] as const;

/** Only allow same-site relative redirects. */
function safeNext(next: string | null): string | null {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null;
}

export function LoginForm({ area }: { area: LoginArea | null }) {
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const patient = area === 'patient';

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
  /** Already logged in as another kind of account (e.g. a doctor opening the booth): who. */
  const [signedInAs, setSignedInAs] = useState<string | null>(null);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => r.json())
      .then((m: { session: { kind: 'staff'; role: string } | { kind: 'patient' } | null }) => {
        const s = m.session;
        if (!s) return;
        const role = s.kind === 'patient' ? 'PATIENT' : s.role;
        const home = role === 'OPERATOR' ? 'booth' : role === 'DOCTOR' ? 'doctor' : role === 'PATIENT' ? 'patient' : 'gov';
        if (area && home !== area) setSignedInAs(ACCOUNT_KIND[role] ?? null);
      })
      .catch(() => {});
  }, [area]);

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

  /**
   * Leave the login page with a full page load, not an in-app navigation: the page we came from (e.g.
   * /doctor) was answered "not logged in → /login" before the login, and Next's client cache would
   * replay that answer, bouncing the user back here on the first try. `replace` also keeps the login
   * page out of the Back history.
   */
  function done(home: string) {
    window.location.replace(new URL(nextFor(next, home), window.location.origin).toString());
  }

  async function loginStaff(e: FormEvent | null, as?: { email: string; password: string }) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    const staffArea = area && area !== 'patient' ? area : undefined;
    const creds = as ?? { email, password };
    const r = await fetchJson<LoginOk>('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...creds, ...(staffArea ? { area: staffArea } : {}) }),
    });
    setBusy(false);
    if (r.ok) return done(r.data.home);
    if ('error' in r && r.error === 'WRONG_AREA' && staffArea) return setError(WRONG_AREA[staffArea]);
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

  async function loginPatient(e: FormEvent | null, patientId?: string, as?: { phone: string; otp: string }) {
    e?.preventDefault();
    const code = as?.otp ?? otp.join('');
    if (code.length !== 6) return setError('Enter the 6-digit code.');
    setBusy(true);
    setError(null);
    const r = await fetchJson<LoginOk | Choices>('/api/auth/patient-login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone: as?.phone ?? phone, otp: code, ...(patientId ? { patientId } : {}) }),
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

  const patientForm = choices ? (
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
  );

  const staffForm = (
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
  );

  const demoStaff = DEMO_STAFF.filter((d) => !area || d.area === area);

  return (
    <div className="flex flex-col gap-5">
      {signedInAs && area && (
        <Callout tone="info">
          You&apos;re logged in as {signedInAs}. To open this page, log in below with {NEEDED[area]}.
        </Callout>
      )}

      {patient ? patientForm : staffForm}

      {error && <Callout tone="critical">{error}</Callout>}

      {demoMode && (
        <section aria-label="Demo accounts" className="flex flex-col gap-2 rounded-lg border border-dashed border-priority-border bg-priority-bg p-4">
          <p className="inline-flex items-center gap-1.5 text-small font-semibold text-priority">
            <FlaskConical aria-hidden className="size-4" />
            Demo accounts: one click to log in
          </p>
          {patient
            ? DEMO_PATIENTS.map(([p, l]) => (
                <Button
                  key={p}
                  variant="secondary"
                  className="h-auto justify-between gap-3 py-2 text-start"
                  disabled={busy}
                  onClick={() => {
                    setPhone(p);
                    setOtpStep(true);
                    setOtp(DEMO_OTP.split(''));
                    void loginPatient(null, undefined, { phone: p, otp: DEMO_OTP });
                  }}
                >
                  <span className="flex flex-col items-start">
                    <span className="font-semibold">{l}</span>
                    <span className="text-caption text-muted-foreground">
                      <bdi dir="ltr">{p}</bdi> · code {DEMO_OTP}
                    </span>
                  </span>
                  <LogIn aria-hidden className="rtl:rotate-180" />
                </Button>
              ))
            : demoStaff.map((d) => (
                <Button
                  key={d.email}
                  variant="secondary"
                  className="h-auto justify-between gap-3 py-2 text-start"
                  disabled={busy}
                  onClick={() => {
                    setEmail(d.email);
                    setPassword(DEMO_PASSWORD);
                    void loginStaff(null, { email: d.email, password: DEMO_PASSWORD });
                  }}
                >
                  <span className="flex flex-col items-start">
                    <span className="font-semibold">{d.label}</span>
                    <span className="font-mono text-caption text-muted-foreground">
                      {d.email} · {DEMO_PASSWORD}
                    </span>
                  </span>
                  <LogIn aria-hidden className="rtl:rotate-180" />
                </Button>
              ))}
        </section>
      )}
    </div>
  );
}
