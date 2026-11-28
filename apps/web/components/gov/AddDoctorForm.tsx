'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { LANG_NAMES, LANGS, SPECIALTIES } from '@nuskha/contracts';
import { fetchJson } from '@/lib/fetchJson';

const empty = { name: '', qualification: '', registrationNumber: '', council: '', phone: '' };

export function AddDoctorForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(empty);
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [languages, setLanguages] = useState<string[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const toggle = (list: string[], set: (v: string[]) => void, v: string) =>
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors([]);
    const r = await fetchJson<{ doctor: { id: string } }>('/api/gov/doctors', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...f, specialties, languages }),
    });
    setBusy(false);
    if (r.ok) {
      setF(empty);
      setSpecialties([]);
      setLanguages([]);
      setOpen(false);
      router.refresh();
      return;
    }
    const body = 'body' in r ? (r.body as { reasons?: string[] } | undefined) : undefined;
    setErrors(body?.reasons ?? ['Could not add doctor.']);
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="self-start rounded-lg bg-neutral-900 px-4 py-2 text-white">
        + Add doctor
      </button>
    );
  }

  const input = 'w-full rounded-md border border-neutral-300 px-3 py-2';
  const chip = (on: boolean) =>
    `rounded-full border px-3 py-1 text-sm ${on ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-300'}`;

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-xl border border-neutral-200 p-5">
      <h2 className="text-lg font-semibold">Add doctor</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {(
          [
            ['name', 'Full name', 'Dr. P. Kumar'],
            ['qualification', 'Qualification', 'MBBS, MD (General Medicine)'],
            ['registrationNumber', 'Registration number', 'TSMC/11111'],
            ['council', 'Medical council', 'Telangana State Medical Council'],
            ['phone', 'Phone (optional)', '10 digits'],
          ] as const
        ).map(([k, label, ph]) => (
          <label key={k} className="flex flex-col gap-1 text-sm">
            {label}
            <input className={input} placeholder={ph} value={f[k]}
              onChange={(e) => setF({ ...f, [k]: e.target.value })} required={k !== 'phone'} />
          </label>
        ))}
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm">Specialties</legend>
        <div className="flex flex-wrap gap-2">
          {SPECIALTIES.map((s) => (
            <button type="button" key={s} className={chip(specialties.includes(s))}
              aria-pressed={specialties.includes(s)} onClick={() => toggle(specialties, setSpecialties, s)}>
              {s}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm">Languages</legend>
        <div className="flex flex-wrap gap-2">
          {LANGS.map((l) => (
            <button type="button" key={l} className={chip(languages.includes(l))}
              aria-pressed={languages.includes(l)} onClick={() => toggle(languages, setLanguages, l)}>
              {LANG_NAMES[l]} <span className="opacity-60">({l})</span>
            </button>
          ))}
        </div>
      </fieldset>
      {errors.length > 0 && (
        <ul role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <p className="text-xs text-neutral-500">New doctors start unverified and receive no cases until verified.</p>
      <div className="flex gap-2">
        <button disabled={busy} className="rounded-lg bg-neutral-900 px-4 py-2 text-white disabled:opacity-50">
          {busy ? 'Saving…' : 'Save doctor'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-4 py-2 text-neutral-600">
          Cancel
        </button>
      </div>
    </form>
  );
}
