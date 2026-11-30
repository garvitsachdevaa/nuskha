'use client';
// Old prescriptions / lab reports: photographed by the helper. Spoken prompt for the patient;
// report cards (English) for the operator; previews open in place (never a new tab on a kiosk).
import { useState } from 'react';
import { Camera, FileText } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { KeyNotSetCallout } from '@/components/shared/status';
import { reportsDone, uploadReport, type ReportUploadResult } from './api';
import { useBoothI18n } from './i18n-context';
import { useSpeakOnce } from './kiosk/KioskContext';
import { OperatorError, Prompt } from './kiosk/parts';

export function ReportScreen({ sessionId, onDone }: { sessionId: string; onDone: () => void }) {
  const { t } = useBoothI18n();
  const [uploaded, setUploaded] = useState<ReportUploadResult[]>([]);
  const [keyBanner, setKeyBanner] = useState<{ key: string; feature: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ReportUploadResult | null>(null);
  useSpeakOnce(t('booth.reports.prompt'));

  async function handleFile(file: File) {
    setBusy(true);
    setError(null);
    const r = await uploadReport(sessionId, file);
    setBusy(false);
    if (!r.ok) return setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
    setUploaded((p) => [...p, r.data]);
    if (r.data.keyNotSet) setKeyBanner(r.data.keyNotSet);
  }

  async function finish() {
    setBusy(true);
    const r = await reportsDone(sessionId);
    setBusy(false);
    if (!r.ok) return setError('keyNotSet' in r ? `Key not set: ${r.keyNotSet.key}` : r.error);
    onDone();
  }

  return (
    <div className="flex w-full max-w-4xl flex-col items-center gap-6">
      <Prompt text={t('booth.reports.prompt')} english="Operator: photograph or upload old prescriptions and lab reports" />
      <label className="flex w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-ink-400 bg-card p-8 text-center hover:border-primary">
        <Camera aria-hidden className="size-14 text-primary" strokeWidth={1.5} />
        <span lang="en" className="text-h3 font-semibold">
          Take a photo or choose a file
        </span>
        <span lang="en" className="text-small text-muted-foreground">
          JPEG · PNG · PDF
        </span>
        <input
          type="file"
          accept="image/*,application/pdf"
          capture="environment"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
            e.target.value = '';
          }}
        />
      </label>
      {keyBanner && <KeyNotSetCallout keyName={keyBanner.key} feature={keyBanner.feature} className="w-full" />}
      {uploaded.length > 0 && (
        <ul lang="en" dir="ltr" className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
          {uploaded.map((u, i) => (
            <li key={u.report.id}>
              <button type="button" onClick={() => setPreview(u)} className="flex w-full items-start gap-3 rounded-lg border border-border bg-card p-4 text-start hover:border-ink-400">
                <FileText aria-hidden className="mt-0.5 size-6 shrink-0 text-secondary-foreground" />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="font-semibold">
                    Report {i + 1} · {u.summary?.docType ?? u.report.docType}
                  </span>
                  <span className="truncate text-small text-muted-foreground">
                    {u.summary ? [...u.summary.findings, ...u.summary.medicines].slice(0, 3).join(' · ') || 'No findings extracted' : 'Original saved; no AI summary'}
                  </span>
                  {u.summary?.abnormal.length ? <Badge tone="priority">Abnormal: {u.summary.abnormal.length}</Badge> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <OperatorError>{error}</OperatorError>}
      <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2">
        <Button size="kiosk" variant="secondary" onClick={() => void finish()} disabled={busy || uploaded.length > 0}>
          {t('booth.reports.skip')}
        </Button>
        <Button size="kiosk" onClick={() => void finish()} disabled={uploaded.length === 0} loading={busy}>
          {t('booth.reports.continue')}
        </Button>
      </div>
      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent lang="en" className="max-w-3xl">
          <DialogTitle>Report preview</DialogTitle>
          {preview && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(preview.report.fileUrl) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview.report.fileUrl} alt="Uploaded report" className="max-h-[60vh] w-full rounded-md object-contain" />
          ) : preview ? (
            <iframe title="Uploaded report" src={preview.report.fileUrl} className="h-[60vh] w-full rounded-md border border-border" />
          ) : null}
          {preview?.summary?.unreadable && <p className="text-small text-priority">Some parts were unreadable. The doctor will see the original.</p>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
