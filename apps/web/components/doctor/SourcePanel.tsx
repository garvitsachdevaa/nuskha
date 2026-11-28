'use client';
import type { ResolvedSource } from './citations';
import { formatVitals, summaryLines } from './citations';

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString() : 'date unknown');

/** Shows what a citation chip points at: original words + English + audio, a report, or readings. */
export function SourcePanel({ source, onClose }: { source: ResolvedSource; onClose: () => void }) {
  return (
    <div
      role="dialog"
      aria-label="Citation source"
      className="fixed inset-x-4 bottom-20 z-40 mx-auto max-w-xl rounded-xl border bg-white p-4 shadow-2xl"
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Source · {source.citation.label}</p>
        <button aria-label="Close source" onClick={onClose} className="text-gray-500 hover:text-gray-900">
          ✕
        </button>
      </div>

      {source.kind === 'patient_statement' && (
        <div className="space-y-2">
          <p className="text-lg" lang={source.utterance.language}>
            “{source.utterance.textOriginal}”
          </p>
          <p className="text-gray-700">
            <span className="text-xs font-semibold text-gray-500">EN </span>
            {source.utterance.textEn ?? <i className="text-gray-400">English translation not available</i>}
          </p>
          <p className="text-xs text-gray-500">
            {source.utterance.speaker.toLowerCase()} · {source.utterance.language} · {time(source.utterance.createdAt)}
          </p>
          {source.utterance.audioUrl ? (
            <audio controls src={source.utterance.audioUrl} className="w-full" />
          ) : (
            <p className="text-xs text-gray-400">No audio recording for this statement.</p>
          )}
        </div>
      )}

      {source.kind === 'report' && (
        <div className="space-y-2">
          <p className="font-semibold">
            {source.report.docType} report · {date(source.report.reportDate)}
          </p>
          <ul className="list-disc pl-5 text-sm text-gray-800">
            {summaryLines(source.report.aiSummary).map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
          <p className="text-xs text-gray-500">AI summary of the uploaded report. Check the file itself in the report viewer.</p>
          <a href={source.report.fileUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold text-blue-700 underline">
            Open file
          </a>
        </div>
      )}

      {source.kind === 'vitals' && (
        <div>
          <p className="text-lg tabular-nums">{formatVitals(source.vitals)}</p>
          <p className="text-xs text-gray-500">
            {source.vitals.source.toLowerCase()} · {new Date(source.vitals.capturedAt).toLocaleString()}
          </p>
        </div>
      )}

      {source.kind === 'history' && (
        <div>
          <p className="text-lg">{source.item.value}</p>
          <p className="text-xs text-gray-500">
            {source.item.type.toLowerCase()} · {source.item.status.toLowerCase()} · source: {source.item.source.replace('_', ' ').toLowerCase()} ·{' '}
            {date(source.item.recordedAt)}
          </p>
        </div>
      )}

      {source.kind === 'missing' && (
        <p className="text-sm text-red-700">The cited record ({source.citation.ref}) was not found in this case.</p>
      )}
    </div>
  );
}
