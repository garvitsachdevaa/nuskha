'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyNotSet } from '@/components/KeyNotSet';
import { fetchJson, type FetchJsonResult } from '@/lib/fetchJson';
import type { KeyNotice, MedicineOption, RxCheck, RxItemView, RxView, SignBlocker } from './types';
import { getJson, sendJson } from './api';
import { DictateButton } from './DictateButton';
import { SignaturePad } from './SignaturePad';
import { Notice } from './Notice';

type Row = {
  key: string;
  id?: string;
  medicineGeneric: string;
  medicineBrand: string;
  strength: string;
  form: string;
  dose: string;
  frequency: string;
  timing: 'BEFORE_FOOD' | 'AFTER_FOOD' | 'ANY';
  durationDays: number;
  instructionsEn: string;
  allowedAlternatives: string[];
  confirmedByDoctor: boolean;
};
type Form = { provisionalDiagnosis: string; adviceEn: string; followUpDays: string; dangerSigns: string[]; rows: Row[] };

const COMMON_DANGER_SIGNS = [
  'Chest pain spreading to the arm or jaw',
  'Breathlessness or sweating',
  'Fainting or confusion',
  'Vomiting blood or black stools',
  'High fever for more than 3 days',
  'Severe stomach pain',
  'Swelling of face or lips, or rash all over the body',
  'Very little urine or unable to drink fluids',
];

const CHECK_TEXT: Record<string, string> = {
  UNKNOWN_MEDICINE: 'Not in the medicine list. Pick a medicine from the list.',
  NOT_ALLOWED_IN_TELECONSULT: 'Cannot be prescribed in a teleconsultation.',
  NEEDS_VIDEO_OR_FOLLOWUP: 'Not allowed in this consult mode. Needs a video consult (or a follow-up).',
};
const BLOCKER_TEXT: Record<string, string> = {
  NO_ITEMS: 'Add at least one medicine.',
  ROW_NOT_CONFIRMED: 'Confirm every row',
  ROW_UNCLEAR: 'Fix the unclear row',
  UNKNOWN_MEDICINE: 'Unknown medicine',
  NOT_ALLOWED_IN_TELECONSULT: 'Not allowed in teleconsultation',
  NEEDS_VIDEO_OR_FOLLOWUP: 'Needs a video consult',
  NO_REGISTRATION_NUMBER: 'Your registration number is missing from your profile.',
  NO_QUALIFICATION: 'Your qualification is missing from your profile.',
  NO_SIGNATURE: 'Add your signature.',
  NO_PREVIEW: 'Preview the patient instructions first.',
  PREVIEW_STALE: 'The draft changed since the preview. Preview again.',
};

let keySeq = 0;
const newKey = () => `r${++keySeq}`;

function toForm(rx: RxView): Form {
  return {
    provisionalDiagnosis: rx.provisionalDiagnosis ?? '',
    adviceEn: rx.adviceEn ?? '',
    followUpDays: rx.followUpDays ? String(rx.followUpDays) : '',
    dangerSigns: rx.dangerSigns,
    rows: rx.items.map((i) => ({
      key: i.id,
      id: i.id,
      medicineGeneric: i.medicineGeneric,
      medicineBrand: i.medicineBrand ?? '',
      strength: i.strength ?? '',
      form: i.form ?? '',
      dose: i.dose,
      frequency: i.frequency,
      timing: i.timing,
      durationDays: i.durationDays,
      instructionsEn: i.instructionsEn ?? '',
      allowedAlternatives: i.allowedAlternatives,
      confirmedByDoctor: i.confirmedByDoctor,
    })),
  };
}

function toBody(f: Form) {
  const days = Number(f.followUpDays);
  return {
    provisionalDiagnosis: f.provisionalDiagnosis || null,
    adviceEn: f.adviceEn || null,
    followUpDays: Number.isInteger(days) && days > 0 ? days : null,
    dangerSigns: f.dangerSigns,
    items: f.rows.map((r) => ({
      ...(r.id ? { id: r.id } : {}),
      medicineGeneric: r.medicineGeneric.trim(),
      medicineBrand: r.medicineBrand.trim() || null,
      strength: r.strength.trim() || null,
      form: r.form.trim() || null,
      dose: r.dose.trim(),
      frequency: r.frequency,
      timing: r.timing,
      durationDays: r.durationDays,
      instructionsEn: r.instructionsEn.trim() || null,
      allowedAlternatives: r.allowedAlternatives,
      confirmedByDoctor: r.confirmedByDoctor,
    })),
  };
}

const rowInvalid = (r: Row) => !r.medicineGeneric.trim() || !r.dose.trim() || !(r.durationDays >= 1);

/**
 * Prescription editor (A4): dictate or type → draft rows → confirm each row → prescribing check per row
 * (R10) → preview with back-translation → sign (R4/R9). Works with no keys via manual entry.
 */
export function RxEditor({
  caseId,
  onClose,
  onCaseChanged,
  onStartVideo,
}: {
  caseId: string;
  onClose: () => void;
  onCaseChanged: () => void;
  /** A8: opens the video consult (sets consult mode VIDEO). */
  onStartVideo?: () => Promise<boolean>;
}) {
  const [rx, setRx] = useState<RxView | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [showTyped, setShowTyped] = useState(false);
  const [keyNotices, setKeyNotices] = useState<KeyNotice[]>([]);
  const [blockers, setBlockers] = useState<SignBlocker[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [videoStub, setVideoStub] = useState(false);
  const revision = useRef(0);

  const apply = useCallback((view: RxView | null) => {
    setRx(view);
    setForm(view ? toForm(view) : null);
    setDirty(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    getJson<{ prescription: RxView | null }>(`/api/doctor/cases/${caseId}/prescription`).then((r) => {
      if (cancelled) return;
      if (r.ok) apply(r.data.prescription);
      else setError('Could not load the prescription.');
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [caseId, apply]);

  const edit = (fn: (f: Form) => Form) => {
    setForm((f) => (f ? fn(f) : f));
    setDirty(true);
    setBlockers([]);
    revision.current++;
  };
  const editRow = (key: string, patch: Partial<Row>) =>
    edit((f) => ({ ...f, rows: f.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) }));

  const handleRx = (r: FetchJsonResult<{ prescription: RxView }>, what: string): RxView | null => {
    if (r.ok) {
      apply(r.data.prescription);
      setError(null);
      return r.data.prescription;
    }
    if ('keyNotSet' in r) {
      setKeyNotices((n) => [...n.filter((x) => x.key !== r.keyNotSet.key), r.keyNotSet]);
      return null;
    }
    setError(`${what} failed (${r.error})`);
    return null;
  };

  const startManual = async () => {
    setBusy('Starting…');
    handleRx(await sendJson<{ prescription: RxView }>(`/api/doctor/cases/${caseId}/prescription`, 'POST'), 'Start');
    setBusy(null);
    onCaseChanged();
  };

  const afterDictation = async (r: FetchJsonResult<{ prescription: RxView }>) => {
    const view = handleRx(r, 'Dictation');
    if (!view && !r.ok && 'keyNotSet' in r && !rx) await startManual(); // key missing → empty editor for manual entry
    onCaseChanged();
  };

  const dictateAudio = async (blob: Blob) => {
    setBusy('Transcribing and structuring…');
    const fd = new FormData();
    fd.append('audio', blob, 'dictation.webm');
    await afterDictation(await fetchJson<{ prescription: RxView }>(`/api/doctor/cases/${caseId}/dictation`, { method: 'POST', body: fd }));
    setBusy(null);
  };

  const dictateText = async () => {
    if (!typed.trim()) return;
    setBusy('Structuring…');
    await afterDictation(await sendJson<{ prescription: RxView }>(`/api/doctor/cases/${caseId}/dictation`, 'POST', { text: typed }));
    setBusy(null);
  };

  const save = async (): Promise<RxView | null> => {
    if (!rx || !form) return null;
    if (form.rows.some(rowInvalid)) {
      setError('Every row needs a medicine, a dose and the number of days.');
      return null;
    }
    const rev = revision.current;
    setBusy('Saving…');
    const r = await sendJson<{ prescription: RxView }>(`/api/doctor/prescriptions/${rx.id}`, 'PUT', toBody(form));
    setBusy(null);
    if (rev !== revision.current && r.ok) {
      setRx(r.data.prescription); // keep the newer local edits; refresh checks only
      return r.data.prescription;
    }
    return handleRx(r, 'Save');
  };

  const preview = async () => {
    const saved = dirty ? await save() : rx;
    if (!saved) return;
    setBusy('Preparing patient instructions…');
    handleRx(await sendJson<{ prescription: RxView }>(`/api/doctor/prescriptions/${saved.id}/preview`, 'POST'), 'Preview');
    setBusy(null);
  };

  const sign = async () => {
    const saved = dirty ? await save() : rx;
    if (!saved) return;
    setBusy('Signing…');
    const r = await sendJson<{ prescription: RxView }>(`/api/doctor/prescriptions/${saved.id}/sign`, 'POST');
    setBusy(null);
    if (!r.ok && 'body' in r && (r.body as { blockers?: SignBlocker[] } | undefined)?.blockers) {
      setBlockers((r.body as { blockers: SignBlocker[] }).blockers);
      return;
    }
    if (handleRx(r, 'Sign')) onCaseChanged();
  };

  const startVideo = async () => {
    setBusy('Switching to video consult…');
    const ok = onStartVideo
      ? await onStartVideo()
      : (await sendJson(`/api/doctor/cases/${caseId}/consult-mode`, 'POST', { mode: 'VIDEO' })).ok;
    setBusy(null);
    if (!ok) return setError('Could not switch to video.');
    setVideoStub(true);
    onCaseChanged();
    const fresh = await getJson<{ prescription: RxView | null }>(`/api/doctor/cases/${caseId}/prescription`);
    if (fresh.ok && fresh.data.prescription) {
      if (dirty) setRx(fresh.data.prescription);
      else apply(fresh.data.prescription);
    }
  };

  const saveSignature = async (dataUrl: string) => {
    const r = await sendJson(`/api/doctor/me/signature`, 'POST', { dataUrl });
    if (r.ok && rx) setRx({ ...rx, doctor: { ...rx.doctor, hasSignature: true } });
    return r.ok;
  };

  const llmMissing = keyNotices.length > 0;
  const signed = rx?.status === 'SIGNED';
  // Client mirror of the server's sign blockers, so Sign is never a button that fails.
  // The server still enforces every blocker (R10 per-row checks included).
  const pending: string[] =
    !rx || !form
      ? []
      : [
          ...(form.rows.length === 0 ? [BLOCKER_TEXT.NO_ITEMS!] : []),
          ...(form.rows.some((r) => !r.confirmedByDoctor) ? [BLOCKER_TEXT.ROW_NOT_CONFIRMED!] : []),
          ...(!rx.doctor.hasSignature ? [BLOCKER_TEXT.NO_SIGNATURE!] : []),
          ...(!rx.preview ? [BLOCKER_TEXT.NO_PREVIEW!] : rx.previewStale || dirty ? [BLOCKER_TEXT.PREVIEW_STALE!] : []),
        ];

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-gray-50" role="dialog" aria-label="Prescription editor">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-white px-4 py-3">
        <div>
          <h2 className="text-lg font-bold">Prescription {signed ? '· signed' : rx ? '· draft' : ''}</h2>
          {rx && (
            <p className="text-xs text-gray-600">
              Consult: {rx.consultMode.replace('_', ' ').toLowerCase()} · {rx.isFirstConsult ? 'first consult' : 'follow-up'} · rules {rx.rulesVersion}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {busy && <span className="text-sm text-gray-600">{busy}</span>}
          {dirty && !busy && <span className="text-xs text-amber-700">Unsaved changes</span>}
          <button onClick={onClose} className="rounded border px-3 py-1 text-sm hover:bg-gray-100">
            Close
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl space-y-4 p-4">
          {error && <p className="rounded border border-red-300 bg-red-50 p-2 text-sm text-red-800">{error}</p>}
          {keyNotices.map((n) => (
            <KeyNotSet key={n.key} keyName={n.key} feature={`${n.feature}: dictation is unavailable, enter the prescription manually`} />
          ))}
          {videoStub && (
            <p className="rounded border border-blue-300 bg-blue-50 p-2 text-sm text-blue-900">
              🎥 Consult mode is now <b>video</b> (video window bottom-right); prescribing checks were re-run for video.
            </p>
          )}

          {!loaded && <p className="text-gray-500">Loading…</p>}

          {loaded && !rx && (
            <section className="space-y-4 rounded-lg border bg-white p-6">
              <p className="text-gray-700">Say the medicines once, the way you would write them. Mixed Hindi/English is fine.</p>
              {!llmMissing && <DictateButton onAudio={(b) => void dictateAudio(b)} disabled={!!busy} />}
              <div className="flex flex-wrap gap-3 text-sm">
                {!llmMissing && (
                  <button onClick={() => setShowTyped((s) => !s)} className="text-blue-700 hover:underline">
                    Type the dictation instead
                  </button>
                )}
                <button onClick={() => void startManual()} className="text-blue-700 hover:underline" disabled={!!busy}>
                  Enter manually (no AI)
                </button>
              </div>
              {showTyped && (
                <div className="space-y-2">
                  <textarea
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    rows={4}
                    className="w-full rounded border p-2 text-sm"
                    placeholder="e.g. Pan 40 ek tablet subah khane se pehle 14 din. Agar Pan na mile to Pantocid. Tel aur masala kam."
                  />
                  <button onClick={() => void dictateText()} disabled={!!busy || !typed.trim()} className="rounded bg-blue-700 px-3 py-1 text-sm font-semibold text-white disabled:opacity-50">
                    Make draft
                  </button>
                </div>
              )}
            </section>
          )}

          {rx && form && (
            <>
              {rx.dictationText && (
                <details className="rounded border bg-white p-3 text-sm">
                  <summary className="cursor-pointer font-semibold">What you dictated</summary>
                  <p className="mt-2 whitespace-pre-wrap text-gray-700">{rx.dictationText}</p>
                  {rx.dictationAudioUrl && <audio controls src={rx.dictationAudioUrl} className="mt-2 w-full" />}
                </details>
              )}
              {(rx.dropped.length > 0 || rx.droppedAlternatives.length > 0) && (
                <div className="rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
                  <p className="font-semibold">Removed because they were not in your dictation:</p>
                  <ul className="list-disc pl-5">
                    {rx.dropped.map((d, i) => (
                      <li key={`d${i}`}>{d.name}</li>
                    ))}
                    {rx.droppedAlternatives.map((d, i) => (
                      <li key={`a${i}`}>
                        alternative “{d.alternative}” for {d.medicine}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 text-xs">Add them by hand if you meant them.</p>
                </div>
              )}

              <section className="space-y-3">
                {form.rows.map((row) => (
                  <RxRow
                    key={row.key}
                    row={row}
                    view={rx.items.find((i) => i.id === row.id)}
                    dirty={dirty}
                    disabled={signed}
                    onChange={(p) => editRow(row.key, p)}
                    onRemove={() => edit((f) => ({ ...f, rows: f.rows.filter((r) => r.key !== row.key) }))}
                    onStartVideo={() => void startVideo()}
                  />
                ))}
                {!signed && (
                  <button
                    onClick={() =>
                      edit((f) => ({
                        ...f,
                        rows: [
                          ...f.rows,
                          { key: newKey(), medicineGeneric: '', medicineBrand: '', strength: '', form: '', dose: '1 tablet', frequency: '1-0-1', timing: 'AFTER_FOOD', durationDays: 5, instructionsEn: '', allowedAlternatives: [], confirmedByDoctor: false },
                        ],
                      }))
                    }
                    className="rounded border border-dashed bg-white px-3 py-2 text-sm hover:bg-gray-50"
                  >
                    + Add medicine
                  </button>
                )}
              </section>

              <section className="grid gap-3 rounded-lg border bg-white p-4 md:grid-cols-2">
                <label className="text-sm">
                  <span className="font-semibold">Provisional diagnosis</span> <span className="text-xs text-gray-500">(your wording; printed for the record)</span>
                  <input disabled={signed} value={form.provisionalDiagnosis} onChange={(e) => edit((f) => ({ ...f, provisionalDiagnosis: e.target.value }))} className="mt-1 w-full rounded border px-2 py-1" />
                </label>
                <label className="text-sm">
                  <span className="font-semibold">Follow-up after (days)</span>
                  <input disabled={signed} type="number" min={1} max={365} value={form.followUpDays} onChange={(e) => edit((f) => ({ ...f, followUpDays: e.target.value }))} className="mt-1 w-32 rounded border px-2 py-1" />
                </label>
                <label className="text-sm md:col-span-2">
                  <span className="font-semibold">Advice</span>
                  <textarea disabled={signed} rows={2} value={form.adviceEn} onChange={(e) => edit((f) => ({ ...f, adviceEn: e.target.value }))} className="mt-1 w-full rounded border px-2 py-1" />
                </label>
                <div className="text-sm md:col-span-2">
                  <span className="font-semibold">Danger signs (come back immediately if…)</span>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {form.dangerSigns.map((d) => (
                      <span key={d} className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-800">
                        {d}
                        {!signed && (
                          <button aria-label={`Remove ${d}`} onClick={() => edit((f) => ({ ...f, dangerSigns: f.dangerSigns.filter((x) => x !== d) }))}>
                            ✕
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                  {!signed && (
                    <select
                      value=""
                      onChange={(e) => e.target.value && edit((f) => ({ ...f, dangerSigns: [...new Set([...f.dangerSigns, e.target.value])] }))}
                      className="mt-2 rounded border px-2 py-1 text-sm"
                    >
                      <option value="">+ Add a common danger sign…</option>
                      {COMMON_DANGER_SIGNS.filter((d) => !form.dangerSigns.includes(d)).map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </section>

              {rx.preview && <PreviewPanel rx={rx} />}

              {!signed && !rx.doctor.hasSignature && <SignaturePad onSave={saveSignature} />}

              {blockers.length > 0 && (
                <div className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-900">
                  <p className="font-semibold">Cannot sign yet:</p>
                  <ul className="list-disc pl-5">
                    {blockers.map((b, i) => (
                      <li key={i}>
                        {BLOCKER_TEXT[b.code] ?? b.code}
                        {b.detail ? `: ${b.detail}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {signed && (
                <p className="rounded border border-green-300 bg-green-50 p-3 text-green-900">
                  ✓ Signed {rx.signedAt ? new Date(rx.signedAt).toLocaleString() : ''} by {rx.doctor.name} ({rx.doctor.qualification}, Reg. {rx.doctor.registrationNumber}).
                  The booth has been told to print it.{' '}
                  <a href={`/rx/${rx.id}/print`} target="_blank" rel="noreferrer" className="font-semibold underline">
                    Open printable prescription
                  </a>
                </p>
              )}
            </>
          )}
        </div>
      </div>

      {rx && !signed && (
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t bg-white px-4 py-3">
          {pending.length > 0 && <p className="me-auto text-sm text-gray-600">To sign: {pending.join(' · ')}</p>}
          <button onClick={() => void save()} disabled={!!busy || !dirty} className="rounded border px-3 py-2 text-sm disabled:opacity-50">
            Save draft
          </button>
          <button onClick={() => void preview()} disabled={!!busy || form?.rows.length === 0} className="rounded border border-blue-700 px-3 py-2 text-sm font-semibold text-blue-700 disabled:opacity-50">
            {rx.preview && !rx.previewStale && !dirty ? 'Preview again' : 'Preview patient instructions'}
          </button>
          <button onClick={() => void sign()} disabled={!!busy || pending.length > 0}className="rounded bg-green-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            Sign prescription
          </button>
        </footer>
      )}
    </div>
  );
}

function RxRow({
  row,
  view,
  dirty,
  disabled,
  onChange,
  onRemove,
  onStartVideo,
}: {
  row: Row;
  view: RxItemView | undefined;
  dirty: boolean;
  disabled: boolean;
  onChange: (p: Partial<Row>) => void;
  onRemove: () => void;
  onStartVideo: () => void;
}) {
  const [options, setOptions] = useState<MedicineOption[]>([]);
  const [alt, setAlt] = useState('');
  const freq = row.frequency.split('-').map((x) => x === '1');
  const unclear = view?.unclear && !row.confirmedByDoctor;
  const check: RxCheck | null = view && !dirty ? view.check : null;

  const search = async (q: string) => {
    const r = await getJson<{ items: MedicineOption[] }>(`/api/doctor/medicines?q=${encodeURIComponent(q)}`);
    if (r.ok) setOptions(r.data.items);
  };

  const pickGeneric = (value: string) => {
    const m = options.find((o) => o.generic === value);
    if (m) onChange({ medicineGeneric: m.generic, strength: m.strengths[0] ?? '', form: m.forms[0] ?? '', medicineBrand: '', confirmedByDoctor: false });
    else onChange({ medicineGeneric: value, confirmedByDoctor: false });
  };
  const listId = `meds-${row.key}`;
  const matched = options.find((o) => o.generic === row.medicineGeneric);

  return (
    <div className={`rounded-lg border bg-white p-3 ${unclear ? 'border-red-500 ring-2 ring-red-200' : ''}`}>
      <div className="grid gap-2 md:grid-cols-12">
        <label className="text-xs md:col-span-3">
          Medicine (generic)
          <input
            list={listId}
            disabled={disabled}
            value={row.medicineGeneric}
            onFocus={() => void search(row.medicineGeneric)}
            onChange={(e) => {
              pickGeneric(e.target.value);
              void search(e.target.value);
            }}
            className="mt-0.5 w-full rounded border px-2 py-1 text-sm font-semibold"
          />
          <datalist id={listId}>
            {options.map((o) => (
              <option key={o.generic} value={o.generic}>
                {o.brands.join(', ')}
              </option>
            ))}
          </datalist>
        </label>
        <label className="text-xs md:col-span-2">
          Brand
          <input list={`${listId}-b`} disabled={disabled} value={row.medicineBrand} onChange={(e) => onChange({ medicineBrand: e.target.value, confirmedByDoctor: false })} className="mt-0.5 w-full rounded border px-2 py-1 text-sm" />
          <datalist id={`${listId}-b`}>{matched?.brands.map((b) => <option key={b} value={b} />)}</datalist>
        </label>
        <label className="text-xs md:col-span-2">
          Strength / form
          <div className="mt-0.5 flex gap-1">
            <input disabled={disabled} value={row.strength} onChange={(e) => onChange({ strength: e.target.value, confirmedByDoctor: false })} className="w-1/2 rounded border px-2 py-1 text-sm" />
            <input disabled={disabled} value={row.form} onChange={(e) => onChange({ form: e.target.value, confirmedByDoctor: false })} className="w-1/2 rounded border px-2 py-1 text-sm" />
          </div>
        </label>
        <label className="text-xs md:col-span-2">
          Dose
          <input disabled={disabled} value={row.dose} onChange={(e) => onChange({ dose: e.target.value, confirmedByDoctor: false })} className="mt-0.5 w-full rounded border px-2 py-1 text-sm" />
        </label>
        <div className="text-xs md:col-span-3">
          When (M / A / N)
          <div className="mt-0.5 flex gap-1">
            {(['🌅 M', '☀️ A', '🌙 N'] as const).map((label, idx) => (
              <button
                key={label}
                type="button"
                disabled={disabled}
                aria-pressed={freq[idx]}
                onClick={() => {
                  const f = [...freq];
                  f[idx] = !f[idx];
                  onChange({ frequency: f.map((x) => (x ? '1' : '0')).join('-'), confirmedByDoctor: false });
                }}
                className={`rounded px-2 py-1 text-xs ${freq[idx] ? 'bg-blue-700 text-white' : 'border bg-white text-gray-600'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <label className="text-xs md:col-span-2">
          Food
          <select disabled={disabled} value={row.timing} onChange={(e) => onChange({ timing: e.target.value as Row['timing'], confirmedByDoctor: false })} className="mt-0.5 w-full rounded border px-1 py-1 text-sm">
            <option value="BEFORE_FOOD">before food</option>
            <option value="AFTER_FOOD">after food</option>
            <option value="ANY">any time</option>
          </select>
        </label>
        <label className="text-xs md:col-span-1">
          Days
          <input disabled={disabled} type="number" min={1} max={365} value={row.durationDays} onChange={(e) => onChange({ durationDays: Number(e.target.value), confirmedByDoctor: false })} className="mt-0.5 w-full rounded border px-2 py-1 text-sm" />
        </label>
        <label className="text-xs md:col-span-4">
          Extra instruction
          <input disabled={disabled} value={row.instructionsEn} onChange={(e) => onChange({ instructionsEn: e.target.value, confirmedByDoctor: false })} className="mt-0.5 w-full rounded border px-2 py-1 text-sm" />
        </label>
        <div className="text-xs md:col-span-5">
          Alternatives you allow
          <div className="mt-0.5 flex flex-wrap items-center gap-1">
            {row.allowedAlternatives.map((a) => (
              <span key={a} className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5">
                {a}
                {!disabled && (
                  <button aria-label={`Remove ${a}`} onClick={() => onChange({ allowedAlternatives: row.allowedAlternatives.filter((x) => x !== a), confirmedByDoctor: false })}>
                    ✕
                  </button>
                )}
              </span>
            ))}
            {!disabled && row.allowedAlternatives.length < 5 && (
              <input
                value={alt}
                onChange={(e) => setAlt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && alt.trim()) {
                    e.preventDefault();
                    onChange({ allowedAlternatives: [...new Set([...row.allowedAlternatives, alt.trim()])], confirmedByDoctor: false });
                    setAlt('');
                  }
                }}
                placeholder="type + Enter"
                className="w-28 rounded border px-1 py-0.5"
              />
            )}
          </div>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2">
        <div className="text-xs">
          {unclear && <span className="mr-2 font-semibold text-red-700">Unclear in dictation: check the name and dose.</span>}
          {check ? (
            check.ok ? (
              <span className="text-green-700">✓ Allowed in this consult mode ({view?.category})</span>
            ) : (
              <span className="text-red-700">
                ⛔ {CHECK_TEXT[check.reason]}
                {check.reason === 'NEEDS_VIDEO_OR_FOLLOWUP' && !disabled && (
                  <button onClick={onStartVideo} className="ml-2 rounded bg-blue-700 px-2 py-0.5 text-white">
                    Start video consult
                  </button>
                )}
              </span>
            )
          ) : (
            <span className="text-gray-500">Prescribing check runs when you save.</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {!disabled && (
            <button onClick={onRemove} className="text-xs text-gray-500 hover:text-red-700">
              Remove
            </button>
          )}
          <label className={`flex items-center gap-1 text-sm font-semibold ${row.confirmedByDoctor ? 'text-green-700' : 'text-gray-700'}`}>
            <input type="checkbox" disabled={disabled} checked={row.confirmedByDoctor} onChange={(e) => onChange({ confirmedByDoctor: e.target.checked })} />
            Confirm
          </label>
        </div>
      </div>
    </div>
  );
}

function PreviewPanel({ rx }: { rx: RxView }) {
  const p = rx.preview!;
  const names = new Map(rx.items.map((i) => [i.id, i.medicineGeneric]));
  return (
    <section className={`rounded-lg border bg-white p-4 ${rx.previewStale ? 'opacity-60' : ''}`}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">What the patient will hear and read</h3>
        <span className="text-xs text-gray-500">
          {p.source === 'agent' ? 'AI-written from your prescription' : 'Built from your prescription fields'} · {p.language}
        </span>
      </div>
      {rx.previewStale && <p className="mb-2 text-sm font-semibold text-amber-700">The draft changed since this preview. Preview again before signing.</p>}
      {p.notices.map((n) => (
        <div key={`${n.key}-${n.feature}`} className="mb-2">
          <Notice notice={n} />
        </div>
      ))}
      {!p.translationAvailable && <p className="mb-2 text-sm text-amber-800">English only: print and calls will use English, and the 🌅☀️🌙 icons carry the dosing.</p>}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2 text-sm">
          <p className="text-xs font-semibold uppercase text-gray-500">Patient language</p>
          {p.items.map((i) => (
            <p key={i.id}>
              <b>{names.get(i.id)}</b>: {i.instructionsPatient}
            </p>
          ))}
          {p.advicePatient && <p>{p.advicePatient}</p>}
          {p.dangerSignsPatient.length > 0 && <p className="text-red-800">⚠ {p.dangerSignsPatient.join(' · ')}</p>}
        </div>
        <div className="space-y-2 text-sm text-gray-700">
          <p className="text-xs font-semibold uppercase text-gray-500">Back-translation (check this)</p>
          {p.backTranslation ? (
            <>
              {p.backTranslation.items.map((i) => (
                <p key={i.id}>
                  <b>{names.get(i.id)}</b>: {i.text}
                </p>
              ))}
              {p.backTranslation.advice && <p>{p.backTranslation.advice}</p>}
              {p.backTranslation.dangerSigns.length > 0 && <p>⚠ {p.backTranslation.dangerSigns.join(' · ')}</p>}
            </>
          ) : (
            <p className="text-gray-400">Not needed (already English) or unavailable.</p>
          )}
        </div>
      </div>
      {p.audioUrl && <audio controls src={p.audioUrl} className="mt-3 w-full" />}
    </section>
  );
}
