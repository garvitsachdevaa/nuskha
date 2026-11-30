'use client';
// Vitals: two panels. Patient side is calm (spoken explanation); operator side (English) is the form:
// unit inside each field, normal range as a hint, out-of-range highlight, "Unavailable" per field,
// read-from-device, and Skip with a required reason. No placeholder numbers (they look like readings).
// Temperature is typed in °F (what clinic thermometers show) and saved as °C (the database unit).
import { useState } from 'react';
import { Cpu, HeartPulse } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Callout } from '@/components/shared/status';
import { cToF, fToC } from '@nuskha/clinical/temperature';
import { cn } from '@/lib/cn';
import { postVitals, readDevice, type VitalsPayload } from './api';
import { useBoothI18n } from './i18n-context';
import { useKiosk, useSpeakOnce } from './kiosk/KioskContext';

type Field = 'bpSys' | 'bpDia' | 'pulse' | 'spo2' | 'tempF' | 'weightKg';
const FIELDS: { key: Field; label: string; unit: string; normal: string; min: number; max: number; step?: number }[] = [
  { key: 'bpSys', label: 'BP systolic', unit: 'mmHg', normal: '90–139', min: 60, max: 260 },
  { key: 'bpDia', label: 'BP diastolic', unit: 'mmHg', normal: '60–89', min: 30, max: 160 },
  { key: 'pulse', label: 'Pulse', unit: 'bpm', normal: '60–100', min: 30, max: 220 },
  { key: 'spo2', label: 'SpO₂', unit: '%', normal: '95–100', min: 50, max: 100 },
  { key: 'tempF', label: 'Temperature', unit: '°F', normal: '97–99', min: 89.6, max: 109.4, step: 0.1 },
  { key: 'weightKg', label: 'Weight', unit: 'kg', normal: '', min: 1, max: 300, step: 0.1 },
];
const OUTSIDE_NORMAL: Partial<Record<Field, (v: number) => boolean>> = {
  bpSys: (v) => v >= 140 || v < 90,
  bpDia: (v) => v >= 90 || v < 60,
  pulse: (v) => v > 100 || v < 60,
  spo2: (v) => v < 95,
  tempF: (v) => v >= 100 || v < 95.9,
};

export function VitalsScreen({ sessionId, onDone, onEmergency }: { sessionId: string; onDone: () => void; onEmergency: () => void }) {
  const { t } = useBoothI18n();
  const { playUrl } = useKiosk();
  const [raw, setRaw] = useState<Partial<Record<Field, string>>>({});
  const [unavailable, setUnavailable] = useState<Partial<Record<Field, boolean>>>({});
  const [fromDevice, setFromDevice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reasons, setReasons] = useState<string[] | null>(null);
  useSpeakOnce(t('booth.vitalsTransition'));

  const values: VitalsPayload = {};
  for (const f of FIELDS) {
    const v = raw[f.key];
    if (unavailable[f.key] || !v || !Number.isFinite(Number(v))) continue;
    if (f.key === 'tempF') values.tempC = fToC(Number(v));
    else values[f.key] = Number(v);
  }
  const hasSomething = Object.keys(values).length > 0;

  async function submit(body: VitalsPayload & { skipReason?: string }) {
    setBusy(true);
    setError(null);
    setReasons(null);
    const r = await postVitals(sessionId, body as VitalsPayload);
    setBusy(false);
    if (!r.ok) {
      if ('keyNotSet' in r) return setError(`Key not set: ${r.keyNotSet.key}`);
      const rs = (r.body as { reasons?: string[] } | undefined)?.reasons;
      if (r.status === 400 && Array.isArray(rs)) return setReasons(rs);
      return setError(r.error);
    }
    if (r.data.emergency) return onEmergency();
    if (r.data.replyAudioUrl) await playUrl(r.data.replyAudioUrl);
    onDone();
  }

  async function device() {
    setBusy(true);
    const r = await readDevice(sessionId);
    setBusy(false);
    if (!r.ok) return setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
    const next: Partial<Record<Field, string>> = {};
    const reading = r.data.reading;
    for (const f of FIELDS) {
      const val = f.key === 'tempF' ? (reading.tempC !== undefined ? cToF(reading.tempC) : undefined) : reading[f.key];
      if (val !== undefined) next[f.key] = String(val);
    }
    setRaw(next);
    setFromDevice(true);
  }

  return (
    <div className="grid w-full max-w-6xl flex-1 grid-cols-1 gap-6 lg:grid-cols-[2fr_3fr]">
      <section className="flex flex-col items-center justify-center gap-4 rounded-xl border border-border bg-card p-8 text-center">
        <HeartPulse aria-hidden className="size-20 text-primary" strokeWidth={1.5} />
        <h1 className="text-h1 font-semibold">{t('booth.vitalsTitle')}</h1>
        <p className="text-h3">{t('booth.vitalsTransition')}</p>
      </section>

      <section lang="en" dir="ltr" className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5" data-density="comfortable">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-title font-semibold">Operator: enter readings</h2>
          <div className="flex items-center gap-2">
            {fromDevice && (
              <Badge tone="info">
                <Cpu aria-hidden /> From device
              </Badge>
            )}
            <Button variant="secondary" onClick={() => void device()} disabled={busy}>
              <Cpu aria-hidden /> Read from device
            </Button>
          </div>
        </header>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {FIELDS.map((f) => {
            const v = raw[f.key] ?? '';
            const n = Number(v);
            const off = !unavailable[f.key] && v !== '' && Number.isFinite(n) && (n < f.min || n > f.max || OUTSIDE_NORMAL[f.key]?.(n));
            return (
              <div key={f.key} className={cn('flex flex-col gap-1 rounded-lg border p-3', off ? 'border-priority-border bg-priority-bg' : 'border-border')}>
                <label htmlFor={`v-${f.key}`} className="text-small font-semibold">
                  {f.label}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id={`v-${f.key}`}
                    type="number"
                    inputMode="decimal"
                    step={f.step ?? 1}
                    disabled={unavailable[f.key]}
                    value={v}
                    onChange={(e) => {
                      setFromDevice(false);
                      setRaw((r) => ({ ...r, [f.key]: e.target.value }));
                    }}
                    className="h-12 w-full min-w-0 rounded-md border border-input bg-card px-3 text-h3 tabular-nums disabled:opacity-40"
                  />
                  <span className="w-14 shrink-0 text-small text-muted-foreground">{f.unit}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-caption text-muted-foreground">
                  <span>{f.normal ? `Normal ${f.normal}` : ' '}</span>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={!!unavailable[f.key]} onChange={(e) => setUnavailable((u) => ({ ...u, [f.key]: e.target.checked }))} />
                    Unavailable
                  </label>
                </div>
              </div>
            );
          })}
        </div>
        {reasons && (
          <Callout tone="warning" title="Please re-measure">
            {reasons.join(' · ')}
          </Callout>
        )}
        {error && <p className="text-small text-emergency">{error}</p>}
        <div className="mt-auto flex flex-wrap justify-end gap-2">
          <ConfirmDialog
            trigger={
              <Button variant="ghost" disabled={busy}>
                Skip vitals
              </Button>
            }
            title="Continue without vitals?"
            body="The doctor will see that vitals were not taken, and why."
            confirmLabel="Skip vitals"
            requireReason={{ label: 'Reason', placeholder: 'e.g. no BP machine today' }}
            onConfirm={(reason) => submit({ skipReason: reason })}
          />
          <Button size="lg" onClick={() => void submit({ ...values, source: fromDevice ? 'DEVICE' : 'MANUAL' })} disabled={!hasSomething} loading={busy}>
            Save and continue
          </Button>
        </div>
      </section>
    </div>
  );
}
