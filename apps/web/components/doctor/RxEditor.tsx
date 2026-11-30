'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BadgeCheck, Ban, Circle, CircleCheck, Eye, Keyboard, PenLine, PencilLine, Plus, Printer, Trash2, TriangleAlert, Video, X } from 'lucide-react';
import { langMeta } from '@nuskha/i18n/lang-meta';
import { KeyNotSet } from '@/components/KeyNotSet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/controls';
import { Field, Input, Textarea } from '@/components/ui/input';
import { toast } from '@/components/ui/toaster';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Afternoon, Morning, Night } from '@/components/shared/pictograms';
import { SkeletonRows } from '@/components/shared/states';
import { Callout, StatusPill } from '@/components/shared/status';
import { Stepper } from '@/components/shared/Stepper';
import { fmtDateTime } from '@/lib/fmt';
import { cn } from '@/lib/cn';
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
  UNKNOWN_MEDICINE: 'Not in the approved medicine list',
  NOT_ALLOWED_IN_TELECONSULT: 'Not allowed in any teleconsultation',
  NEEDS_VIDEO_OR_FOLLOWUP: 'Not allowed on this consult',
};

/** What a blocked row means and what the doctor can do (Telemedicine Practice Guidelines, R10). */
function checkHelp(reason: string, category: string | null | undefined): string {
  if (reason === 'UNKNOWN_MEDICINE') return 'Type a few letters of the generic or brand name and pick it from the suggestions, or remove this row.';
  if (reason === 'NOT_ALLOWED_IN_TELECONSULT') return 'This medicine needs an in-person visit. Remove it.';
  if (category === 'LIST_B') return 'List B medicines can only be continued on a follow-up visit for a patient already taking them. Remove it, or switch to a video consult.';
  if (category === 'LIST_A') return 'List A medicines need a video consult on a first visit; without video only over-the-counter (List O) medicines are allowed. Remove it, or switch to a video consult.';
  return 'Remove it, or switch to a video consult.';
}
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
  const [btChecked, setBtChecked] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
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
    setBtChecked(false); // any change invalidates the back-translation check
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
  const needsBackTranslationCheck = !!rx?.preview?.backTranslation && !rx.previewStale && !dirty;
  // Client mirror of the server's sign blockers + the back-translation tick, so Sign is never a button
  // that fails. The server still enforces every blocker (R10 per-row checks included).
  // Each item says where to go to fix it (clicking an unfinished item scrolls there).
  const firstRow = (bad: (r: Row) => boolean) => {
    const r = form?.rows.find(bad);
    return r ? `rx-row-${r.key}` : 'rx-medicines';
  };
  const checklist: { label: string; done: boolean; target: string }[] =
    !rx || !form
      ? []
      : [
          { label: 'At least one medicine', done: form.rows.length > 0, target: 'rx-medicines' },
          { label: 'Every row confirmed', done: form.rows.length > 0 && form.rows.every((r) => r.confirmedByDoctor), target: firstRow((r) => !r.confirmedByDoctor) },
          { label: 'All medicines allowed (R10)', done: !rx.items.some((i) => !i.check.ok), target: firstRow((r) => !rx.items.find((i) => i.id === r.id)?.check.ok) },
          { label: 'Patient instructions previewed', done: !!rx.preview && !rx.previewStale && !dirty, target: 'rx-preview-button' },
          ...(rx.preview?.backTranslation ? [{ label: 'Back-translation checked', done: btChecked && needsBackTranslationCheck, target: 'rx-backtranslation' }] : []),
          { label: 'Signature on file', done: rx.doctor.hasSignature, target: 'rx-signature' },
        ];
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const ready = checklist.length > 0 && checklist.every((c) => c.done);
  const step = !rx ? 0 : signed ? 3 : rx.preview && !rx.previewStale && !dirty ? 2 : 1;

  const requestClose = () => {
    if (dirty && !signed) setConfirmClose(true);
    else onClose();
  };

  return (
    <div className="flex h-full flex-col bg-background" aria-label="Prescription editor">
      <header className="flex flex-col gap-3 border-b border-border bg-card px-5 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-h3 font-semibold">Prescription</h2>
          {signed ? <StatusPill tone="success" icon={BadgeCheck}>Signed</StatusPill> : rx ? <StatusPill tone="info">Draft</StatusPill> : null}
          {rx && (
            <span className="text-small text-secondary-foreground">
              {rx.consultMode.replace('_', ' ').toLowerCase()} consult · {rx.isFirstConsult ? 'first consult' : 'follow-up'} · rules {rx.rulesVersion}
            </span>
          )}
          <div className="ms-auto flex items-center gap-2">
            {busy && <span className="text-small text-secondary-foreground">{busy}</span>}
            {dirty && !busy && <span className="text-small text-priority">Unsaved changes</span>}
            <Button variant="ghost" size="icon" onClick={requestClose} aria-label="Close prescription">
              <X />
            </Button>
          </div>
        </div>
        <Stepper steps={[{ label: 'Dictate' }, { label: 'Review' }, { label: 'Preview' }, { label: 'Sign' }]} current={step} />
      </header>

      <div className="flex-1 overflow-y-auto">
        <div className="flex flex-col gap-4 p-5">
          {error && <Callout tone="critical">{error}</Callout>}
          {keyNotices.map((n) => (
            <KeyNotSet key={n.key} keyName={n.key} feature={`${n.feature}: dictation is unavailable, enter the prescription manually`} />
          ))}
          {videoStub && (
            <Callout tone="info" icon={Video} title="Consult mode is now video">
              Prescribing checks were re-run for video.
            </Callout>
          )}

          {!loaded && <SkeletonRows rows={4} />}

          {loaded && !rx && (
            <Card>
              <CardContent className="flex flex-col gap-4 pt-5">
                <p className="text-body">Say the medicines once, the way you would write them. Mixed Hindi and English is fine.</p>
                {!llmMissing && <DictateButton onAudio={(b) => void dictateAudio(b)} disabled={!!busy} />}
                <div className="flex flex-wrap gap-2">
                  {!llmMissing && (
                    <Button variant="secondary" size="sm" onClick={() => setShowTyped((s) => !s)}>
                      <Keyboard aria-hidden /> Type the dictation instead
                    </Button>
                  )}
                  <Button variant="secondary" size="sm" onClick={() => void startManual()} disabled={!!busy}>
                    <PencilLine aria-hidden /> Enter manually (no AI)
                  </Button>
                </div>
                {showTyped && (
                  <div className="flex flex-col gap-2">
                    <Textarea value={typed} onChange={(e) => setTyped(e.target.value)} rows={4} placeholder="e.g. Pan 40 ek tablet subah khane se pehle 14 din. Agar Pan na mile to Pantocid. Tel aur masala kam." />
                    <Button className="self-start" onClick={() => void dictateText()} disabled={!typed.trim()} loading={!!busy}>
                      Make draft
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {rx && form && (
            <>
              {rx.dictationText && (
                <details className="rounded-lg border border-border bg-card p-3 text-small">
                  <summary className="cursor-pointer font-semibold">What you dictated</summary>
                  <p className="mt-2 whitespace-pre-wrap">{rx.dictationText}</p>
                  {rx.dictationAudioUrl && <audio controls src={rx.dictationAudioUrl} className="mt-2 w-full" />}
                </details>
              )}
              {(rx.dropped.length > 0 || rx.droppedAlternatives.length > 0) && (
                <Callout tone="warning" title="Removed because they were not in your dictation">
                  <ul className="list-disc ps-5">
                    {rx.dropped.map((d, i) => (
                      <li key={`d${i}`}>{d.name}</li>
                    ))}
                    {rx.droppedAlternatives.map((d, i) => (
                      <li key={`a${i}`}>
                        alternative “{d.alternative}” for {d.medicine}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 text-small">Add them by hand if you meant them.</p>
                </Callout>
              )}

              <section id="rx-medicines" className="flex scroll-mt-4 flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-title font-semibold">Medicines</h3>
                  {!signed && form.rows.some((r) => !r.confirmedByDoctor && !rx.items.find((i) => i.id === r.id)?.unclear) && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => edit((f) => ({ ...f, rows: f.rows.map((r) => (rx.items.find((i) => i.id === r.id)?.unclear ? r : { ...r, confirmedByDoctor: true })) }))}
                    >
                      <CircleCheck aria-hidden /> Confirm all rows I checked
                    </Button>
                  )}
                </div>
                {form.rows.map((row) => (
                  <RxRow
                    key={row.key}
                    row={row}
                    view={rx.items.find((i) => i.id === row.id)}
                    dirty={dirty}
                    disabled={signed}
                    onChange={(p) => editRow(row.key, p)}
                    onRemove={() => {
                      const removed = row;
                      edit((f) => ({ ...f, rows: f.rows.filter((r) => r.key !== row.key) }));
                      toast(`Removed ${removed.medicineGeneric || 'row'}`, {
                        action: { label: 'Undo', onClick: () => edit((f) => ({ ...f, rows: [...f.rows, removed] })) },
                      });
                    }}
                    onStartVideo={() => void startVideo()}
                  />
                ))}
                {!signed && (
                  <Button
                    variant="secondary"
                    className="self-start border-dashed"
                    onClick={() =>
                      edit((f) => ({
                        ...f,
                        rows: [
                          ...f.rows,
                          { key: newKey(), medicineGeneric: '', medicineBrand: '', strength: '', form: '', dose: '1 tablet', frequency: '1-0-1', timing: 'AFTER_FOOD', durationDays: 5, instructionsEn: '', allowedAlternatives: [], confirmedByDoctor: false },
                        ],
                      }))
                    }
                  >
                    <Plus aria-hidden /> Add medicine
                  </Button>
                )}
              </section>

              <Card>
                <CardContent className="grid grid-cols-1 gap-4 pt-5 md:grid-cols-2">
                  <Field id="rx-dx" label="Provisional diagnosis" hint="Your wording; printed for the record">
                    <Input disabled={signed} value={form.provisionalDiagnosis} onChange={(e) => edit((f) => ({ ...f, provisionalDiagnosis: e.target.value }))} />
                  </Field>
                  <Field id="rx-fu" label="Follow-up after (days)">
                    <Input disabled={signed} type="number" min={1} max={365} value={form.followUpDays} onChange={(e) => edit((f) => ({ ...f, followUpDays: e.target.value }))} className="w-32" />
                  </Field>
                  <Field id="rx-advice" label="Advice" className="md:col-span-2">
                    <Textarea disabled={signed} rows={2} value={form.adviceEn} onChange={(e) => edit((f) => ({ ...f, adviceEn: e.target.value }))} />
                  </Field>
                  <div className="flex flex-col gap-2 md:col-span-2">
                    <span className="text-small font-medium">Danger signs (come back or call 108 immediately if…)</span>
                    <div className="flex flex-wrap gap-1.5">
                      {form.dangerSigns.length === 0 && <span className="text-small text-muted-foreground">None added yet.</span>}
                      {form.dangerSigns.map((d) => (
                        <Badge key={d} tone="emergency" className="border-emergency-border bg-emergency-bg text-emergency">
                          <TriangleAlert aria-hidden />
                          {d}
                          {!signed && (
                            <button
                              aria-label={`Remove ${d}`}
                              className="ms-0.5"
                              onClick={() => {
                                edit((f) => ({ ...f, dangerSigns: f.dangerSigns.filter((x) => x !== d) }));
                                toast(`Removed danger sign`, { action: { label: 'Undo', onClick: () => edit((f) => ({ ...f, dangerSigns: [...f.dangerSigns, d] })) } });
                              }}
                            >
                              <X className="size-3" />
                            </button>
                          )}
                        </Badge>
                      ))}
                    </div>
                    {!signed && (
                      <select
                        value=""
                        onChange={(e) => e.target.value && edit((f) => ({ ...f, dangerSigns: [...new Set([...f.dangerSigns, e.target.value])] }))}
                        className="h-9 max-w-md rounded-md border border-input bg-card px-2 text-small"
                        aria-label="Add a common danger sign"
                      >
                        <option value="">Add a common danger sign…</option>
                        {COMMON_DANGER_SIGNS.filter((d) => !form.dangerSigns.includes(d)).map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </CardContent>
              </Card>

              {rx.preview && <PreviewPanel rx={rx} checked={btChecked} onChecked={setBtChecked} disabled={signed || rx.previewStale || dirty} />}

              {!signed && !rx.doctor.hasSignature && (
                <div id="rx-signature" className="scroll-mt-4">
                  <SignaturePad onSave={saveSignature} />
                </div>
              )}

              {blockers.length > 0 && (
                <Callout tone="critical" title="Cannot sign yet">
                  <ul className="list-disc ps-5">
                    {blockers.map((b, i) => (
                      <li key={i}>
                        {BLOCKER_TEXT[b.code] ?? b.code}
                        {b.detail ? `: ${b.detail}` : ''}
                      </li>
                    ))}
                  </ul>
                </Callout>
              )}

              {signed && (
                <Callout
                  tone="success"
                  icon={BadgeCheck}
                  title={`Signed ${rx.signedAt ? `${fmtDateTime(new Date(rx.signedAt))} IST` : ''} by ${rx.doctor.name}`}
                  action={
                    <Button variant="secondary" size="sm" asChild>
                      <a href={`/rx/${rx.id}/print`} target="_blank" rel="noreferrer">
                        <Printer aria-hidden /> Open printable prescription
                      </a>
                    </Button>
                  }
                >
                  {rx.doctor.qualification} · Reg. <bdi dir="ltr">{rx.doctor.registrationNumber}</bdi>. The booth has been told to print it.
                </Callout>
              )}
            </>
          )}
        </div>
      </div>

      {rx && !signed && (
        <footer className="flex flex-wrap items-center gap-3 border-t border-border bg-card px-5 py-3">
          <ul className="me-auto flex flex-wrap gap-x-3 gap-y-1 text-small" aria-label="Ready to sign checklist">
            {checklist.map((c) => (
              <li key={c.label} className={cn('inline-flex items-center gap-1', c.done ? 'text-success' : 'text-muted-foreground')}>
                {c.done ? (
                  <>
                    <CircleCheck aria-hidden className="size-4" />
                    {c.label}
                  </>
                ) : (
                  <button type="button" onClick={() => jump(c.target)} className="inline-flex items-center gap-1 underline decoration-dotted underline-offset-2 hover:text-foreground">
                    <Circle aria-hidden className="size-4" />
                    {c.label}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <Button variant="secondary" onClick={() => void save()} disabled={!!busy || !dirty}>
            Save draft
          </Button>
          <Button id="rx-preview-button" variant="secondary" onClick={() => void preview()} disabled={!!busy || form?.rows.length === 0}>
            <Eye aria-hidden /> {rx.preview && !rx.previewStale && !dirty ? 'Preview again' : 'Preview for patient'}
          </Button>
          <ConfirmDialog
            trigger={
              <Button disabled={!!busy || !ready}>
                <PenLine aria-hidden /> Sign ({checklist.filter((c) => c.done).length}/{checklist.length})
              </Button>
            }
            title="Sign this prescription?"
            body={
              <div className="flex flex-col gap-1 text-small">
                <p>
                  {rx.doctor.name}, {rx.doctor.qualification}, Reg. <bdi dir="ltr">{rx.doctor.registrationNumber}</bdi>
                </p>
                <p>
                  Teleconsultation · {rx.consultMode.replace('_', ' ').toLowerCase()} · {form?.rows.length} medicine(s){form?.followUpDays ? ` · follow-up in ${form.followUpDays} days` : ''}
                </p>
                <p className="mt-1">Once signed, it is printed at the booth and the patient gets a call. It cannot be edited afterwards.</p>
              </div>
            }
            confirmLabel="Sign prescription"
            onConfirm={async () => {
              await sign();
            }}
          />
        </footer>
      )}

      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title="Close without saving?"
        body="Your unsaved changes to this prescription will be lost."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={() => onClose()}
      />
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
  const freq = row.frequency.split('-').map((x) => x !== '0');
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
  const field = 'h-9 w-full rounded-md border border-input bg-card px-2 text-small disabled:opacity-60';
  const slots = [
    { Icon: Morning, label: 'Morning' },
    { Icon: Afternoon, label: 'Afternoon' },
    { Icon: Night, label: 'Night' },
  ];

  return (
    <div id={`rx-row-${row.key}`} className={cn('scroll-mt-4 rounded-lg border bg-card p-3', unclear ? 'border-priority-border border-s-4 border-s-priority' : 'border-border', row.confirmedByDoctor && 'border-success-border')}>
      <div className="grid gap-3 md:grid-cols-12">
        <label className="flex flex-col gap-1 text-caption font-medium text-secondary-foreground md:col-span-4">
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
            className={cn(field, 'text-body font-semibold text-foreground')}
          />
          <datalist id={listId}>
            {options.map((o) => (
              <option key={o.generic} value={o.generic}>
                {o.brands.join(', ')}
              </option>
            ))}
          </datalist>
        </label>
        <label className="flex flex-col gap-1 text-caption font-medium text-secondary-foreground md:col-span-3">
          Brand
          <input list={`${listId}-b`} disabled={disabled} value={row.medicineBrand} onChange={(e) => onChange({ medicineBrand: e.target.value, confirmedByDoctor: false })} className={field} />
          <datalist id={`${listId}-b`}>{matched?.brands.map((b) => <option key={b} value={b} />)}</datalist>
        </label>
        <label className="flex flex-col gap-1 text-caption font-medium text-secondary-foreground md:col-span-3">
          Strength / form
          <span className="flex gap-1">
            <input aria-label="Strength" disabled={disabled} value={row.strength} onChange={(e) => onChange({ strength: e.target.value, confirmedByDoctor: false })} className={field} />
            <input aria-label="Form" disabled={disabled} value={row.form} onChange={(e) => onChange({ form: e.target.value, confirmedByDoctor: false })} className={field} />
          </span>
        </label>
        <label className="flex flex-col gap-1 text-caption font-medium text-secondary-foreground md:col-span-2">
          Dose
          <input disabled={disabled} value={row.dose} onChange={(e) => onChange({ dose: e.target.value, confirmedByDoctor: false })} className={field} />
        </label>

        <div className="flex flex-col gap-1 text-caption font-medium text-secondary-foreground md:col-span-4">
          When
          <div className="inline-flex w-fit overflow-hidden rounded-md border border-input" role="group" aria-label="Morning, afternoon, night">
            {slots.map(({ Icon, label }, idx) => (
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
                className={cn('flex items-center gap-1.5 border-e border-input px-2.5 py-1.5 text-small last:border-e-0 disabled:opacity-60', freq[idx] ? 'bg-primary text-primary-foreground' : 'bg-card text-secondary-foreground hover:bg-muted')}
              >
                <Icon title={label} size={18} />
                {label}
              </button>
            ))}
          </div>
        </div>
        <label className="flex flex-col gap-1 text-caption font-medium text-secondary-foreground md:col-span-3">
          Food
          <select disabled={disabled} value={row.timing} onChange={(e) => onChange({ timing: e.target.value as Row['timing'], confirmedByDoctor: false })} className={field}>
            <option value="BEFORE_FOOD">Before food</option>
            <option value="AFTER_FOOD">After food</option>
            <option value="ANY">Any time</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-caption font-medium text-secondary-foreground md:col-span-2">
          Days
          <input disabled={disabled} type="number" min={1} max={365} value={row.durationDays} onChange={(e) => onChange({ durationDays: Number(e.target.value), confirmedByDoctor: false })} className={cn(field, 'tabular-nums')} />
        </label>
        <label className="flex flex-col gap-1 text-caption font-medium text-secondary-foreground md:col-span-3">
          Extra instruction
          <input disabled={disabled} value={row.instructionsEn} onChange={(e) => onChange({ instructionsEn: e.target.value, confirmedByDoctor: false })} className={field} />
        </label>
        <div className="flex flex-col gap-1 text-caption font-medium text-secondary-foreground md:col-span-12">
          Alternatives you allow (R5: only these are shown to the patient)
          <div className="flex flex-wrap items-center gap-1">
            {row.allowedAlternatives.map((a) => (
              <Badge key={a} tone="outline">
                {a}
                {!disabled && (
                  <button aria-label={`Remove ${a}`} onClick={() => onChange({ allowedAlternatives: row.allowedAlternatives.filter((x) => x !== a), confirmedByDoctor: false })}>
                    <X className="size-3" />
                  </button>
                )}
              </Badge>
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
                placeholder="Type and press Enter"
                className="h-7 w-44 rounded-md border border-input bg-card px-2 text-small"
              />
            )}
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
        <div className="flex flex-wrap items-center gap-2 text-small">
          {unclear && (
            <StatusPill tone="priority" icon={TriangleAlert}>
              Unclear in dictation: check name and dose
            </StatusPill>
          )}
          {check ? (
            check.ok ? (
              <StatusPill tone="success" icon={CircleCheck}>
                Allowed in this consult mode{view?.category ? ` (${view.category})` : ''}
              </StatusPill>
            ) : (
              <>
                <StatusPill tone="emergency" icon={Ban}>
                  {CHECK_TEXT[check.reason]}
                  {view?.category && check.reason === 'NEEDS_VIDEO_OR_FOLLOWUP' ? ` (${view.category.replace('_', ' ')})` : ''}
                </StatusPill>
                <span className="basis-full text-small text-secondary-foreground">{checkHelp(check.reason, view?.category)}</span>
                {check.reason === 'NEEDS_VIDEO_OR_FOLLOWUP' && !disabled && (
                  <Button size="sm" variant="secondary" onClick={onStartVideo}>
                    <Video aria-hidden /> Switch to video
                  </Button>
                )}
              </>
            )
          ) : (
            <span className="text-muted-foreground">Prescribing check (R10) runs when you save.</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {!disabled && (
            <Button variant="ghost" size="sm" onClick={onRemove}>
              <Trash2 aria-hidden /> Remove
            </Button>
          )}
          <label className={cn('flex items-center gap-2 text-body font-semibold', row.confirmedByDoctor ? 'text-success' : 'text-foreground')}>
            <Checkbox disabled={disabled} checked={row.confirmedByDoctor} onCheckedChange={(v) => onChange({ confirmedByDoctor: v === true })} />
            Confirmed
          </label>
        </div>
      </div>
    </div>
  );
}

function PreviewPanel({ rx, checked, onChecked, disabled }: { rx: RxView; checked: boolean; onChecked: (v: boolean) => void; disabled: boolean }) {
  const p = rx.preview!;
  const names = new Map(rx.items.map((i) => [i.id, i.medicineGeneric]));
  return (
    <Card className={cn(rx.previewStale && 'opacity-60')}>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>What the patient will hear and read</CardTitle>
        <span className="text-small text-muted-foreground">
          {p.source === 'agent' ? 'AI-written from your prescription' : 'Built from your prescription fields'} · {langMeta(p.language).englishName}
        </span>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {rx.previewStale && <Callout tone="warning">The draft changed since this preview. Preview again before signing.</Callout>}
        {p.notices.map((n) => (
          <Notice key={`${n.key}-${n.feature}`} notice={n} />
        ))}
        {!p.translationAvailable && <Callout tone="info">English only: the printout and calls use English, and the dose pictograms carry the timing.</Callout>}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-2 rounded-md border border-border p-3 text-small">
            <p className="text-caption font-semibold text-secondary-foreground">Patient language (AI translation)</p>
            <div lang={p.language.split('-')[0]} className="flex flex-col gap-2">
              {p.items.map((i) => (
                <p key={i.id}>
                  <b lang="en">{names.get(i.id)}</b>: {i.instructionsPatient}
                </p>
              ))}
              {p.advicePatient && <p>{p.advicePatient}</p>}
              {p.dangerSignsPatient.length > 0 && <p className="text-emergency">{p.dangerSignsPatient.join(' · ')}</p>}
            </div>
          </div>
          <div className="flex flex-col gap-2 rounded-md border border-border bg-muted p-3 text-small">
            <p className="text-caption font-semibold text-secondary-foreground">Back-translation to English: check this</p>
            {p.backTranslation ? (
              <>
                {p.backTranslation.items.map((i) => (
                  <p key={i.id}>
                    <b>{names.get(i.id)}</b>: {i.text}
                  </p>
                ))}
                {p.backTranslation.advice && <p>{p.backTranslation.advice}</p>}
                {p.backTranslation.dangerSigns.length > 0 && <p>{p.backTranslation.dangerSigns.join(' · ')}</p>}
              </>
            ) : (
              <p className="text-muted-foreground">Not needed (already English) or unavailable.</p>
            )}
          </div>
        </div>
        {p.backTranslation && (
          <label id="rx-backtranslation" className="flex scroll-mt-4 items-center gap-2 text-body font-medium">
            <Checkbox checked={checked} disabled={disabled} onCheckedChange={(v) => onChecked(v === true)} />I checked the back-translation and it says what I meant
          </label>
        )}
        {p.audioUrl && <audio controls src={p.audioUrl} className="w-full" />}
      </CardContent>
    </Card>
  );
}
