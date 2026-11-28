'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

type Labels = {
  specialty: string; notSure: string; where: string; booth: string; video: string; when: string; confirm: string; error: string;
};

export function BookForm({ specialties, slots, labels }: {
  specialties: string[]; slots: { iso: string; label: string }[]; labels: Labels;
}) {
  const router = useRouter();
  const [specialty, setSpecialty] = useState('Not sure');
  const [mode, setMode] = useState<'BOOTH' | 'HOME_VIDEO'>('BOOTH');
  const [slot, setSlot] = useState(slots[0]?.iso ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const choice = (on: boolean) =>
    `rounded-xl border-2 px-4 py-3 text-left text-lg ${on ? 'border-teal-700 bg-teal-50 font-semibold' : 'border-neutral-200 bg-white'}`;

  async function book() {
    setBusy(true);
    setError(false);
    const r = await fetch('/api/patient/appointments', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ specialty, mode, slotStart: slot }),
    });
    setBusy(false);
    if (r.ok) router.refresh();
    else setError(true);
  }

  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-xl font-bold">{labels.specialty}</legend>
        <select value={specialty} onChange={(e) => setSpecialty(e.target.value)}
          className="rounded-xl border-2 border-neutral-200 bg-white px-4 py-3 text-lg">
          <option value="Not sure">{labels.notSure}</option>
          {specialties.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-xl font-bold">{labels.where}</legend>
        <button type="button" aria-pressed={mode === 'BOOTH'} onClick={() => setMode('BOOTH')} className={choice(mode === 'BOOTH')}>
          🏥 {labels.booth}
        </button>
        <button type="button" aria-pressed={mode === 'HOME_VIDEO'} onClick={() => setMode('HOME_VIDEO')} className={choice(mode === 'HOME_VIDEO')}>
          📱 {labels.video}
        </button>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-xl font-bold">{labels.when}</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {slots.map((s) => (
            <button key={s.iso} type="button" aria-pressed={slot === s.iso} onClick={() => setSlot(s.iso)} className={choice(slot === s.iso)}>
              {s.label}
            </button>
          ))}
        </div>
      </fieldset>

      <button type="button" onClick={book} disabled={busy || !slot}
        className="rounded-xl bg-teal-700 px-5 py-4 text-xl font-bold text-white disabled:opacity-50">
        {labels.confirm}
      </button>
      {error && <p role="alert" className="text-red-700">{labels.error}</p>}
    </div>
  );
}
