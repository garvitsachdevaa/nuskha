'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { fetchJson } from '@/lib/fetchJson';
import { nextFor } from './next-for';

type Tab = 'staff' | 'patient';
type LoginOk = { ok: true; home: string };
type Choices = { choices: { id: string; name: string; age: number }[] };

const ERRORS: Record<string, string> = {
  INVALID_CREDENTIALS: 'Wrong email or password.',
  INVALID_OTP: 'Wrong OTP.',
  NO_PATIENT: 'No patient is registered with this phone number.',
  OTP_NOT_CONFIGURED: 'Patient login is only available in demo mode.',
  INVALID_INPUT: 'Please check the details you entered.',
};

const DEMO_STAFF = [
  ['operator@nuskha.dev', 'Booth operator'],
  ['dr.rao@nuskha.dev', 'Doctor (General Medicine)'],
  ['dr.mehta@nuskha.dev', 'Doctor (Cardiology, on call)'],
  ['gov@nuskha.dev', 'Government admin'],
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

  const [tab, setTab] = useState<Tab>(next?.startsWith('/patient') ? 'patient' : 'staff');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [choices, setChoices] = useState<Choices['choices'] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demoMode, setDemoMode] = useState(false);

  useEffect(() => {
    fetch('/api/config')
      .then((r) => r.json())
      .then((c: { demoMode?: boolean }) => setDemoMode(!!c.demoMode))
      .catch(() => {});
  }, []);

  function done(home: string) {
    router.push(nextFor(next, home));
    router.refresh();
  }

  async function loginStaff(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await fetchJson<LoginOk>('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    setBusy(false);
    if (r.ok) return done(r.data.home);
    setError('error' in r ? (ERRORS[r.error] ?? 'Login failed.') : 'Login failed.');
  }

  async function loginPatient(e: FormEvent | null, patientId?: string) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    const r = await fetchJson<LoginOk | Choices>('/api/auth/patient-login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone, otp, ...(patientId ? { patientId } : {}) }),
    });
    setBusy(false);
    if (r.ok) {
      if ('choices' in r.data) return setChoices(r.data.choices);
      return done(r.data.home);
    }
    setError('error' in r ? (ERRORS[r.error] ?? 'Login failed.') : 'Login failed.');
  }

  const tabClass = (t: Tab) =>
    `flex-1 rounded-lg px-4 py-2 text-base font-medium ${
      tab === t ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-700'
    }`;
  const input = 'w-full rounded-lg border border-neutral-300 px-3 py-2 text-lg';

  return (
    <div className="flex flex-col gap-5">
      {denied && (
        <p role="alert" className="rounded-lg bg-amber-50 p-3 text-amber-900">
          Your account can&apos;t open that page. Log in with a different account.
        </p>
      )}

      <div className="flex gap-2">
        <button type="button" className={tabClass('staff')} onClick={() => setTab('staff')}>
          Staff
        </button>
        <button type="button" className={tabClass('patient')} onClick={() => setTab('patient')}>
          Patient
        </button>
      </div>

      {tab === 'staff' ? (
        <form onSubmit={loginStaff} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            Email
            <input className={input} type="email" autoComplete="username" value={email}
              onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="flex flex-col gap-1">
            Password
            <input className={input} type="password" autoComplete="current-password" value={password}
              onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <button disabled={busy} className="rounded-lg bg-neutral-900 px-4 py-3 text-lg text-white disabled:opacity-50">
            {busy ? 'Logging in…' : 'Log in'}
          </button>
        </form>
      ) : choices ? (
        <div className="flex flex-col gap-3">
          <p className="text-lg font-medium">Who is this for?</p>
          {choices.map((c) => (
            <button key={c.id} type="button" disabled={busy} onClick={() => loginPatient(null, c.id)}
              className="rounded-lg border border-neutral-300 px-4 py-3 text-left text-lg hover:border-neutral-500">
              {c.name} <span className="text-neutral-500">({c.age})</span>
            </button>
          ))}
          <button type="button" className="text-sm text-neutral-500 underline" onClick={() => setChoices(null)}>
            Back
          </button>
        </div>
      ) : (
        <form onSubmit={loginPatient} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            Phone number
            <input className={input} inputMode="numeric" pattern="\d{10}" maxLength={10} value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} required />
          </label>
          <label className="flex flex-col gap-1">
            OTP
            <input className={input} inputMode="numeric" autoComplete="one-time-code" value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} required />
          </label>
          <button disabled={busy} className="rounded-lg bg-neutral-900 px-4 py-3 text-lg text-white disabled:opacity-50">
            {busy ? 'Checking…' : 'Log in'}
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">
          {error}
        </p>
      )}

      {demoMode && (
        <details className="rounded-lg bg-neutral-50 p-3 text-sm text-neutral-600">
          <summary className="cursor-pointer">Demo accounts</summary>
          {tab === 'staff' ? (
            <ul className="mt-2 flex flex-col gap-1">
              {DEMO_STAFF.map(([e, label]) => (
                <li key={e}>
                  <button type="button" className="underline" onClick={() => { setEmail(e); setPassword('demo1234'); }}>
                    {e}
                  </button>{' '}
                  — {label}
                </li>
              ))}
              <li className="mt-1">Password for all: demo1234</li>
            </ul>
          ) : (
            <p className="mt-2">Phone 9000000001 (Shubham) or 9000000002 (Lakshmi). OTP: the demo OTP (default 123456).</p>
          )}
        </details>
      )}
    </div>
  );
}
