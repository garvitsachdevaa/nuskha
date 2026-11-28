'use client';
import { useState } from 'react';
import { postVitals, readDevice, type VitalsPayload } from './api';
import { playAudio } from './audio';
import { useBoothText } from './i18n-context';
import { BigButton, BilingualPrompt } from './ui';

type Field = keyof Omit<VitalsPayload, 'source'>;

const FIELDS: { key: Field; label: string; unit: string; placeholder: string; step?: number }[] = [
  { key: 'bpSys', label: 'BP (systolic)', unit: 'mmHg', placeholder: '120' },
  { key: 'bpDia', label: 'BP (diastolic)', unit: 'mmHg', placeholder: '80' },
  { key: 'pulse', label: 'Pulse', unit: 'bpm', placeholder: '72' },
  { key: 'spo2', label: 'SpO₂', unit: '%', placeholder: '98' },
  { key: 'tempC', label: 'Temperature', unit: '°C', placeholder: '36.8', step: 0.1 },
  { key: 'weightKg', label: 'Weight', unit: 'kg', placeholder: '60', step: 0.1 },
];

export function VitalsScreen({
  sessionId,
  onDone,
  onEmergency,
}: {
  sessionId: string;
  onDone: () => void;
  onEmergency: () => void;
}) {
  const [values, setValues] = useState<VitalsPayload>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reasons, setReasons] = useState<string[] | null>(null);

  const pleaseWait = useBoothText('booth.pleaseWait');

  async function readFromDevice() {
    setBusy(true);
    setError(null);
    const r = await readDevice(sessionId);
    setBusy(false);
    if (!r.ok) {
      setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
      return;
    }
    setValues({ ...r.data.reading, source: 'DEVICE' });
  }

  async function save() {
    setBusy(true);
    setError(null);
    setReasons(null);
    const r = await postVitals(sessionId, values);
    setBusy(false);
    if (!r.ok) {
      if ('keyNotSet' in r) {
        setError(`Key not set: ${r.keyNotSet.key}`);
      } else if (r.status === 400 && Array.isArray((r.body as { reasons?: string[] })?.reasons)) {
        setReasons(((r.body as { reasons?: string[] }).reasons ?? []).slice(0, 10));
      } else {
        setError(r.error);
      }
      return;
    }
    if (r.data.emergency) {
      onEmergency();
      return;
    }
    if (r.data.replyAudioUrl) await playAudio(r.data.replyAudioUrl);
    onDone();
  }

  function set(key: Field, raw: string) {
    const v = raw.trim();
    setValues((prev) => {
      const next = { ...prev };
      if (v === '') {
        delete next[key];
      } else {
        const parsed = Number(v);
        if (Number.isFinite(parsed)) next[key] = parsed;
      }
      return next;
    });
  }

  const hasSomething = Object.keys(values).some((k) => k !== 'source');

  return (
    <main className="mx-auto flex min-h-[80vh] w-full max-w-3xl flex-col gap-6 p-6">
      <BilingualPrompt primary="Vitals" english="Operator: measure and type in each reading" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {FIELDS.map((f) => (
          <label key={f.key} className="flex flex-col gap-2 rounded-xl border border-neutral-200 bg-white p-4">
            <span className="text-lg font-semibold">
              {f.label} <span className="text-neutral-500">({f.unit})</span>
            </span>
            <input
              type="number"
              inputMode="decimal"
              step={f.step ?? 1}
              placeholder={f.placeholder}
              value={values[f.key] ?? ''}
              onChange={(e) => set(f.key, e.target.value)}
              className="rounded-lg border border-neutral-300 px-4 py-3 text-3xl tabular-nums"
            />
          </label>
        ))}
      </div>
      {reasons ? (
        <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-900">
          <p className="font-semibold">Please re-measure:</p>
          <ul className="list-disc pl-6">{reasons.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      ) : null}
      {error ? <p className="text-red-600">{error}</p> : null}
      <div className="flex flex-wrap gap-3">
        <BigButton onClick={readFromDevice} disabled={busy} variant="ghost">
          🩺 Read from device
        </BigButton>
        <BigButton onClick={save} disabled={busy || !hasSomething} variant="primary">
          {busy ? pleaseWait : 'Save & continue →'}
        </BigButton>
      </div>
    </main>
  );
}
