'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { Fact } from '@nuskha/contracts';
import type { CaseView as CaseViewData, Citation, HistoryView, ReportView } from './types';
import { resolveCitation, formatVitals, summaryLines, type ResolvedSource } from './citations';
import { SourcePanel } from './SourcePanel';
import { AskPanel, type AskTab } from './AskPanel';
import { RxEditor } from './RxEditor';
import { VideoPanel, type VideoRoomInfo } from './VideoPanel';
import { Countdown, UrgencyBadge, useNow } from './ui';
import { getJson, isUnauthenticated, sendJson } from './api';

const LANG: Record<string, string> = { 'te-IN': 'Telugu', 'hi-IN': 'Hindi', 'en-IN': 'English', 'ta-IN': 'Tamil' };
const SEVERITY: Record<'CRITICAL' | 'IMPORTANT' | 'INFO', string> = {
  CRITICAL: 'border-red-500 bg-red-50 text-red-900',
  IMPORTANT: 'border-amber-400 bg-amber-50 text-amber-900',
  INFO: 'border-gray-300 bg-gray-50 text-gray-800',
};
const SECTIONS = [
  ['symptoms', 'Symptoms'],
  ['history', 'History'],
  ['medicines', 'Medicines'],
  ['allergies', 'Allergies'],
  ['vitals', 'Vitals'],
  ['reports', 'Reports'],
] as const;

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ok'; data: CaseViewData }
  | { kind: 'denied'; reason: 'ACCESS_EXPIRED' | 'NO_ACCESS' }
  | { kind: 'error'; message: string };

export function CaseView({ caseId }: { caseId: string }) {
  const router = useRouter();
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [source, setSource] = useState<ResolvedSource | null>(null);
  const [requested, setRequested] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ open: boolean; tab: AskTab }>({ open: false, tab: 'ai' });
  const [newAnswer, setNewAnswer] = useState(false);
  const [rxOpen, setRxOpen] = useState(false);
  const [videoRoom, setVideoRoom] = useState<VideoRoomInfo | null>(null);
  const now = useNow(1000);

  const fetchCase = useCallback(async (): Promise<LoadState> => {
    const r = await getJson<CaseViewData>(`/api/doctor/cases/${caseId}`);
    if (r.ok) return { kind: 'ok', data: r.data };
    if (isUnauthenticated(r)) {
      router.replace(`/login?next=/doctor/case/${caseId}`);
      return { kind: 'loading' };
    }
    if ('status' in r && r.status === 403) {
      const reason = (r.body as { reason?: string } | undefined)?.reason;
      return { kind: 'denied', reason: reason === 'ACCESS_EXPIRED' ? 'ACCESS_EXPIRED' : 'NO_ACCESS' };
    }
    return { kind: 'error', message: 'error' in r ? r.error : 'Could not load case' };
  }, [caseId, router]);

  const reload = useCallback(() => fetchCase().then(setState), [fetchCase]);

  useEffect(() => {
    let cancelled = false;
    fetchCase().then((s) => {
      if (!cancelled) setState(s);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchCase]);

  const requestAccess = async () => {
    const r = await sendJson<{ alreadyPending: boolean }>(`/api/doctor/cases/${caseId}/request-access`, 'POST');
    setRequested(
      r.ok
        ? r.data.alreadyPending
          ? 'A request is already pending. The patient will get a call to allow access.'
          : 'Request sent. The patient will get a call to allow access again.'
        : 'Could not send the request.',
    );
  };

  /** A8: start (or reopen) the video consult; consult mode becomes VIDEO (R10 unlocks LIST_A). */
  const startVideo = async (): Promise<boolean> => {
    const r = await sendJson<VideoRoomInfo>(`/api/doctor/cases/${caseId}/video`, 'POST');
    if (!r.ok) return false;
    setVideoRoom(r.data);
    void reload();
    return true;
  };

  const confirmHistory = async (item: HistoryView) => {
    const r = await sendJson(`/api/doctor/cases/${caseId}/history/${item.id}/confirm`, 'POST');
    if (r.ok) void reload();
  };

  const header = (
    <div className="flex items-center justify-between gap-3 border-b bg-white px-4 py-2 text-sm">
      <Link href="/doctor" className="font-semibold text-blue-700 hover:underline">
        ← Queue
      </Link>
    </div>
  );

  if (state.kind === 'loading') return <Shell header={header}>Loading case…</Shell>;
  if (state.kind === 'error') return <Shell header={header}>Could not load the case: {state.message}</Shell>;
  if (state.kind === 'denied') {
    return (
      <Shell header={header}>
        {state.reason === 'ACCESS_EXPIRED' ? (
          <div className="space-y-3">
            <p className="text-lg font-semibold">Your access to this case has expired.</p>
            <p className="text-gray-600">The records are kept. The patient has to allow access again.</p>
            {requested ? (
              <p className="rounded bg-blue-50 p-3 text-blue-900">{requested}</p>
            ) : (
              <button onClick={requestAccess} className="rounded bg-blue-700 px-4 py-2 font-semibold text-white">
                Request access
              </button>
            )}
          </div>
        ) : (
          <p className="text-lg">You don&apos;t have access to this case.</p>
        )}
      </Shell>
    );
  }

  const c = state.data;
  const open = (citation: Citation) => setSource(resolveCitation(c, citation));
  const latestVitals = c.vitals[0];

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      {header}

      {/* Header */}
      <section className="border-b bg-white px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">
              {c.patient.name}, {c.patient.age} <span className="text-base font-normal text-gray-500">{c.patient.sex.toLowerCase()}</span>
            </h1>
            <p className="text-sm text-gray-600">
              {c.booth.name} · speaks {LANG[c.patient.language] ?? c.patient.language} · {c.consultMode.replace('_', ' ').toLowerCase()} ·{' '}
              {c.isFirstConsult ? 'first consult' : 'follow-up'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <UrgencyBadge urgency={c.urgency} />
            {c.openedAt ? (
              <span className="text-xs text-gray-500">Opened {new Date(c.openedAt).toLocaleTimeString()}</span>
            ) : (
              <Countdown label="SLA" until={c.slaDueAt} now={now} warnBelowMs={5 * 60_000} />
            )}
            <Countdown label="Access" until={c.accessExpiresAt} now={now} warnBelowMs={60 * 60_000} />
          </div>
        </div>
      </section>

      <div className="mx-auto grid max-w-7xl gap-4 p-4 lg:grid-cols-3">
        {/* Left column */}
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <p className="text-lg">{c.package?.oneLine ?? c.chiefComplaintEn}</p>
            <p className="mt-1 text-sm text-gray-500" lang={c.patient.language}>
              Patient&apos;s words: “{c.chiefComplaintOriginal}”
            </p>
          </Card>

          {c.package ? (
            <>
              {c.package.highlights.length > 0 && (
                <div className="space-y-2">
                  {c.package.highlights.map((h, i) => (
                    <div key={i} className={`rounded-lg border-l-4 p-3 ${SEVERITY[h.severity]}`}>
                      <span className="mr-2 text-xs font-bold">{h.severity}</span>
                      {h.text}
                      <Chips citations={h.citations} onOpen={open} />
                    </div>
                  ))}
                </div>
              )}
              <Card>
                {(() => {
                  // Captured vitals fill an empty AI "vitals" section (the summary must not contradict the
                  // Vitals card). Empty sections fold into one line instead of six "None recorded" rows.
                  const sections = SECTIONS.map(([key, title]) => {
                    let facts = c.package!.sections[key];
                    if (key === 'vitals' && facts.length === 0 && latestVitals) {
                      facts = [
                        {
                          text: formatVitals(latestVitals),
                          citations: [{ kind: 'vitals' as const, ref: latestVitals.id, label: 'Captured vitals' }],
                        },
                      ];
                    }
                    return { key, title, facts };
                  });
                  const empty = sections.filter((s) => s.facts.length === 0);
                  return (
                    <>
                      {sections
                        .filter((s) => s.facts.length > 0)
                        .map((s) => (
                          <FactSection key={s.key} title={s.title} facts={s.facts} onOpen={open} />
                        ))}
                      {empty.length > 0 && (
                        <p className="py-2 text-sm text-gray-500">
                          Not mentioned: {empty.map((s) => s.title.toLowerCase()).join(', ')}.
                          {empty.some((s) => s.key === 'allergies') && ' Allergies not recorded. Ask before prescribing.'}
                        </p>
                      )}
                    </>
                  );
                })()}
              </Card>
            </>
          ) : (
            <Card>
              <p className="mb-2 text-sm text-gray-500">No structured case summary yet. Patient statements:</p>
              <ul className="space-y-1">
                {c.utterances
                  .filter((u) => u.speaker === 'PATIENT')
                  .map((u) => (
                    <li key={u.id}>
                      {u.textEn ?? u.textOriginal}
                      <Chips citations={[{ kind: 'patient_statement', ref: u.id, label: 'Patient said' }]} onOpen={open} />
                    </li>
                  ))}
              </ul>
            </Card>
          )}

          <Card title="Medical history on record">
            {c.history.length === 0 && <p className="text-sm text-gray-500">Nothing recorded.</p>}
            <ul className="divide-y">
              {c.history.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-2 py-2">
                  <div>
                    <span className="font-medium">{h.value}</span>{' '}
                    <span className="text-xs text-gray-500">
                      {h.type.toLowerCase()} · {h.status.toLowerCase()} · {h.source === 'REPORT' ? 'proposed from a report, unconfirmed' : h.source.replace('_', ' ').toLowerCase()}
                    </span>
                    {h.source === 'REPORT' && h.sourceRef && (
                      <Chips citations={[{ kind: 'report', ref: h.sourceRef, label: 'Source report' }]} onOpen={open} />
                    )}
                  </div>
                  {h.source === 'REPORT' && (
                    <button onClick={() => confirmHistory(h)} className="rounded border border-green-600 px-2 py-1 text-sm text-green-700 hover:bg-green-50">
                      Confirm
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </div>

        {/* Right column */}
        <div className="space-y-4">
          <ReportViewer reports={c.reports} />

          <Card title="Vitals">
            {latestVitals ? (
              <>
                <p className="text-lg tabular-nums">{formatVitals(latestVitals)}</p>
                <p className="text-xs text-gray-500">
                  {latestVitals.source.toLowerCase()} · {new Date(latestVitals.capturedAt).toLocaleString()}
                </p>
              </>
            ) : (
              <p className="text-sm text-gray-500">No vitals captured.</p>
            )}
          </Card>

          {/* R3: doctor-only, clearly labelled, collapsed by default. */}
          <details className="rounded-lg border border-purple-200 bg-purple-50 p-3">
            <summary className="cursor-pointer font-semibold text-purple-900">AI-generated considerations, not a diagnosis</summary>
            {c.considerations && c.considerations.items.length > 0 ? (
              <ul className="mt-2 space-y-2 text-sm">
                {c.considerations.items.map((it, i) => (
                  <li key={i}>
                    <span className="font-medium">{it.category}</span>
                    <span className="text-gray-700">: {it.rationale}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-gray-600">None available for this case.</p>
            )}
            <p className="mt-2 text-xs text-purple-800">For the doctor only. Never shown to the patient.</p>
          </details>
        </div>
      </div>

      {/* Action bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex flex-wrap justify-center gap-2 border-t bg-white p-3 shadow-[0_-2px_8px_rgba(0,0,0,0.05)]">
        <button onClick={() => setAsk({ open: true, tab: 'ai' })} className="rounded border px-3 py-2 text-sm hover:bg-gray-100">
          Ask AI
        </button>
        <button
          onClick={() => {
            setNewAnswer(false);
            setAsk({ open: true, tab: 'patient' });
          }}
          className="relative rounded border px-3 py-2 text-sm hover:bg-gray-100"
        >
          Ask patient
          {newAnswer && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-green-500" aria-label="New answer" />}
        </button>
        <button onClick={() => void startVideo()} className="rounded border px-3 py-2 text-sm hover:bg-gray-100">
          {videoRoom ? 'Video on' : 'Start video'}
        </button>
        <button onClick={() => setRxOpen(true)} className="rounded bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800">
          {c.status === 'SIGNED' ? 'View prescription' : c.status === 'RX_DRAFTED' ? 'Open prescription draft' : 'Dictate prescription'}
        </button>
        <ActionButton label="Refer" soon="a later step" />
        <Link href="/doctor" className="rounded border px-3 py-2 text-sm hover:bg-gray-100">
          Return to queue
        </Link>
      </nav>

      <AskPanel
        caseId={c.id}
        doctorId={c.viewerDoctorId}
        patientLanguage={c.patient.language}
        open={ask.open}
        tab={ask.tab}
        onTab={(tab) => setAsk({ open: true, tab })}
        onClose={() => setAsk((a) => ({ ...a, open: false }))}
        onOpenCitation={open}
        onPatientAnswer={() => setNewAnswer(true)}
      />

      {rxOpen && <RxEditor caseId={c.id} onClose={() => setRxOpen(false)} onCaseChanged={() => void reload()} onStartVideo={startVideo} />}
      {videoRoom && <VideoPanel room={videoRoom} onClose={() => setVideoRoom(null)} />}

      {source && <SourcePanel source={source} onClose={() => setSource(null)} />}
    </div>
  );
}

function Shell({ header, children }: { header: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-gray-50">
      {header}
      <main className="mx-auto max-w-xl p-8 text-gray-700">{children}</main>
    </div>
  );
}

function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border bg-white p-4 shadow-sm">
      {title && <h2 className="mb-2 font-semibold text-gray-800">{title}</h2>}
      {children}
    </section>
  );
}

function Chips({ citations, onOpen }: { citations: Citation[]; onOpen: (c: Citation) => void }) {
  return (
    <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
      {citations.map((ct, i) => (
        <button
          key={`${ct.ref}-${i}`}
          onClick={() => onOpen(ct)}
          className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs text-blue-800 hover:bg-blue-100"
          title="Show source"
        >
          {ct.kind === 'patient_statement' ? '🗣' : ct.kind === 'report' ? '📄' : ct.kind === 'vitals' ? '❤️' : '📋'} {ct.label}
        </button>
      ))}
    </span>
  );
}

function FactSection({ title, facts, onOpen }: { title: string; facts: Fact[]; onOpen: (c: Citation) => void }) {
  return (
    <div className="border-b py-2 last:border-0">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">{title}</h3>
      {facts.length === 0 ? (
        <p className="text-sm text-gray-400">None recorded</p>
      ) : (
        <ul className="mt-1 space-y-1">
          {facts.map((f, i) => (
            <li key={i}>
              {f.text}
              <Chips citations={f.citations} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function isImage(url: string) {
  return url.startsWith('data:image/') || /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(url);
}

function ReportViewer({ reports }: { reports: ReportView[] }) {
  const [idx, setIdx] = useState(0);
  const r = reports[Math.min(idx, reports.length - 1)];
  return (
    <section className="rounded-lg border bg-white p-4 shadow-sm">
      <h2 className="mb-2 font-semibold text-gray-800">Reports</h2>
      {!r ? (
        <p className="text-sm text-gray-500">No reports uploaded.</p>
      ) : (
        <>
          {reports.length > 1 && (
            <div className="mb-2 flex flex-wrap gap-1">
              {reports.map((x, i) => (
                <button
                  key={x.id}
                  onClick={() => setIdx(i)}
                  className={`rounded px-2 py-0.5 text-xs ${i === idx ? 'bg-gray-800 text-white' : 'bg-gray-100'}`}
                >
                  {x.docType} {x.reportDate ? new Date(x.reportDate).toLocaleDateString() : ''}
                </button>
              ))}
            </div>
          )}
          {isImage(r.fileUrl) ? (
            // eslint-disable-next-line @next/next/no-img-element -- uploaded files / data URLs, not static assets
            <img src={r.fileUrl} alt={`${r.docType} report`} className="w-full rounded border" />
          ) : (
            <iframe src={r.fileUrl} title={`${r.docType} report`} className="h-96 w-full rounded border" />
          )}
          <ul className="mt-2 list-disc pl-5 text-sm text-gray-700">
            {summaryLines(r.aiSummary).map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-gray-500">
            {r.fromThisVisit ? 'Uploaded at this visit' : 'From an earlier visit'} · AI summary, check against the file.
          </p>
        </>
      )}
    </section>
  );
}

function ActionButton({ label, soon, primary }: { label: string; soon: string; primary?: boolean }) {
  return (
    <button
      disabled
      title={`Coming in ${soon}`}
      className={`cursor-not-allowed rounded px-3 py-2 text-sm opacity-60 ${primary ? 'bg-blue-700 text-white' : 'border'}`}
    >
      {label}
    </button>
  );
}
