'use client';
import { useState } from 'react';
import { KeyNotSet } from '@/components/KeyNotSet';
import { reportsDone, uploadReport, type ReportUploadResult } from './api';
import { BigButton, BilingualPrompt } from './ui';
import { useBoothText } from './i18n-context';

export function ReportScreen({
  sessionId,
  onDone,
}: {
  sessionId: string;
  onDone: () => void;
}) {
  const [uploaded, setUploaded] = useState<ReportUploadResult[]>([]);
  const [keyBanner, setKeyBanner] = useState<{ key: string; feature: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pleaseWait = useBoothText('booth.pleaseWait');

  async function handleFile(file: File) {
    setBusy(true);
    setError(null);
    const r = await uploadReport(sessionId, file);
    setBusy(false);
    if (!r.ok) {
      setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
      return;
    }
    setUploaded((prev) => [...prev, r.data]);
    if (r.data.keyNotSet) setKeyBanner(r.data.keyNotSet);
  }

  async function finish() {
    setBusy(true);
    const r = await reportsDone(sessionId);
    setBusy(false);
    if (!r.ok) {
      setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
      return;
    }
    onDone();
  }

  return (
    <main className="mx-auto flex min-h-[80vh] w-full max-w-3xl flex-col gap-6 p-6">
      <BilingualPrompt
        primary="Reports"
        english="Operator: photograph or upload any old prescriptions or lab reports"
      />
      {keyBanner ? <KeyNotSet keyName={keyBanner.key} feature={keyBanner.feature} /> : null}

      <label className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-blue-400 bg-blue-50 p-10 text-center hover:bg-blue-100">
        <span className="text-5xl">📷</span>
        <span className="text-xl font-semibold">Take a photo or pick a file</span>
        <span className="text-sm text-neutral-500">JPEG · PNG · PDF</span>
        <input
          type="file"
          accept="image/*,application/pdf"
          capture="environment"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
            e.target.value = '';
          }}
          disabled={busy}
        />
      </label>

      {busy ? <p className="text-center text-neutral-500">{pleaseWait}</p> : null}
      {error ? <p className="text-red-600">{error}</p> : null}

      {uploaded.length > 0 ? (
        <section className="space-y-3">
          <h3 className="text-xl font-semibold">Uploaded ({uploaded.length})</h3>
          <ul className="space-y-3">
            {uploaded.map((u, i) => (
              <li key={u.report.id} className="rounded-xl border border-neutral-200 bg-white p-4">
                <div className="flex items-baseline justify-between gap-4">
                  <a
                    href={u.report.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-600 underline"
                  >
                    Report {i + 1}
                  </a>
                  <span className="text-sm text-neutral-500">
                    {u.summary?.docType ?? u.report.docType}
                    {u.summary?.date ? ` · ${u.summary.date}` : ''}
                  </span>
                </div>
                {u.summary ? (
                  <dl className="mt-2 space-y-1 text-sm">
                    {u.summary.findings.length ? (
                      <div>
                        <dt className="font-semibold">Findings:</dt>
                        <dd>{u.summary.findings.join(', ')}</dd>
                      </div>
                    ) : null}
                    {u.summary.abnormal.length ? (
                      <div>
                        <dt className="font-semibold text-amber-800">Abnormal:</dt>
                        <dd>{u.summary.abnormal.join(' · ')}</dd>
                      </div>
                    ) : null}
                    {u.summary.medicines.length ? (
                      <div>
                        <dt className="font-semibold">Medicines:</dt>
                        <dd>{u.summary.medicines.join(', ')}</dd>
                      </div>
                    ) : null}
                    {u.summary.unreadable ? (
                      <p className="text-amber-700">
                        Some parts were unreadable — the doctor will see the original.
                      </p>
                    ) : null}
                  </dl>
                ) : (
                  <p className="mt-2 text-sm text-neutral-500">
                    Original saved. Summary skipped (no AI key).
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex gap-3">
        <BigButton onClick={finish} disabled={busy} variant="primary">
          {uploaded.length > 0 ? 'Done & continue →' : 'Skip →'}
        </BigButton>
      </div>
    </main>
  );
}
