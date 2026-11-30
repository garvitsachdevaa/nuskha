'use client';
// What a citation points at: original words + English + audio, a report, readings or a history item.
// Opens as a side sheet so it never covers the action bar.
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Callout } from '@/components/shared/status';
import { fmtDate, fmtDateTime, fmtTime } from '@/lib/fmt';
import type { ResolvedSource } from './citations';
import { formatVitals, summaryLines } from './citations';

export function SourcePanel({ source, onClose }: { source: ResolvedSource | null; onClose: () => void }) {
  return (
    <Sheet open={!!source} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="end">
        {source && (
          <>
            <SheetHeader>
              <SheetTitle>Source</SheetTitle>
              <SheetDescription>{source.citation.label}</SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-3 px-5 pb-6 text-body">
              {source.kind === 'patient_statement' && (
                <>
                  <blockquote lang={source.utterance.language.split('-')[0]} className="border-s-4 border-border ps-3 text-title">
                    “{source.utterance.textOriginal}”
                  </blockquote>
                  <p>
                    <span className="me-1 text-caption font-semibold text-muted-foreground">English (AI translation)</span>
                    {source.utterance.textEn ?? <i className="text-muted-foreground">Not available</i>}
                  </p>
                  <p className="text-small text-muted-foreground">
                    {source.utterance.speaker.toLowerCase()} · {source.utterance.language} · {fmtTime(new Date(source.utterance.createdAt))} IST
                  </p>
                  {source.utterance.audioUrl ? <audio controls src={source.utterance.audioUrl} className="w-full" /> : <p className="text-small text-muted-foreground">No recording for this statement.</p>}
                </>
              )}
              {source.kind === 'report' && (
                <>
                  <p className="font-semibold">
                    {source.report.docType} report · {source.report.reportDate ? fmtDate(new Date(source.report.reportDate)) : 'date unknown'}
                  </p>
                  <ul className="list-disc ps-5 text-small">
                    {summaryLines(source.report.aiSummary).map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                  <p className="text-small text-muted-foreground">AI summary of the uploaded file. Check the file itself.</p>
                  {/\.(png|jpe?g|gif|webp)(\?|$)/i.test(source.report.fileUrl) ? (
                    // eslint-disable-next-line @next/next/no-img-element -- uploaded files
                    <img src={source.report.fileUrl} alt={`${source.report.docType} report`} className="w-full rounded-md border border-border" />
                  ) : (
                    <iframe src={source.report.fileUrl} title="Report file" className="h-[60vh] w-full rounded-md border border-border" />
                  )}
                </>
              )}
              {source.kind === 'vitals' && (
                <>
                  <p className="text-title tabular-nums">{formatVitals(source.vitals)}</p>
                  <p className="text-small text-muted-foreground">
                    {source.vitals.source.toLowerCase()} · {fmtDateTime(new Date(source.vitals.capturedAt))} IST
                  </p>
                </>
              )}
              {source.kind === 'history' && (
                <>
                  <p className="text-title">{source.item.value}</p>
                  <p className="text-small text-muted-foreground">
                    {source.item.type.toLowerCase()} · {source.item.status.toLowerCase()} · source: {source.item.source.replace('_', ' ').toLowerCase()} · {fmtDate(new Date(source.item.recordedAt))}
                  </p>
                </>
              )}
              {source.kind === 'missing' && <Callout tone="warning" title="Record not found">The cited record ({source.citation.ref}) is not in this case.</Callout>}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
