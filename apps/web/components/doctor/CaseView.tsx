'use client';
// Case workspace (spec §6.3): sticky header (identity, urgency, timers, status, PINNED allergies + latest
// vitals), three panes (summary | vitals + reports | Ask rail + AI considerations), and one action bar.
// The prescription editor opens as a drawer over this page so the case stays visible.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, BadgeCheck, CircleAlert, FilePenLine, FileText, HeartPulse, Lock, MessageCircle, Sparkles, Video } from 'lucide-react';
import type { Fact } from '@nuskha/contracts';
import { langMeta } from '@nuskha/i18n/lang-meta';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cToF, formatTempF } from '@nuskha/clinical/temperature';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toaster';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Countdown, useNow } from '@/components/shared/Countdown';
import { ErrorState, SkeletonRows } from '@/components/shared/states';
import { AIBlock, Callout, StatusPill, UrgencyPill } from '@/components/shared/status';
import { TranslationStatus } from '@/components/shared/translation';
import { fmtDateTime, fmtTime } from '@/lib/fmt';
import { cn } from '@/lib/cn';
import type { CaseView as CaseViewData, Citation, HistoryView, ReportView, VitalsView } from './types';
import { resolveCitation, summaryLines, type ResolvedSource } from './citations';
import { CitationChip } from './CitationChip';
import { SourcePanel } from './SourcePanel';
import { AskPanel, type AskTab } from './AskPanel';
import { RxEditor } from './RxEditor';
import { VideoPanel, type VideoRoomInfo } from './VideoPanel';
import { getJson, isUnauthenticated, sendJson } from './api';

const SECTIONS = [
  ['symptoms', 'Symptoms'],
  ['history', 'History'],
  ['medicines', 'Current medicines'],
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
  const [askTab, setAskTab] = useState<AskTab>('ai');
  const [newAnswer, setNewAnswer] = useState(false);
  const [rxOpen, setRxOpen] = useState(false);
  const [videoRoom, setVideoRoom] = useState<VideoRoomInfo | null>(null);
  const now = useNow(15_000);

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
    if (!r.ok) {
      toast.error('Could not start the video consult.');
      return false;
    }
    setVideoRoom(r.data);
    void reload();
    return true;
  };

  const confirmHistory = async (item: HistoryView) => {
    const r = await sendJson(`/api/doctor/cases/${caseId}/history/${item.id}/confirm`, 'POST');
    if (r.ok) void reload();
  };

  if (state.kind === 'loading')
    return (
      <Page>
        <SkeletonRows rows={6} />
      </Page>
    );
  if (state.kind === 'error')
    return (
      <Page>
        <ErrorState body={`Could not load the case: ${state.message}`} onRetry={() => void reload()} />
      </Page>
    );
  if (state.kind === 'denied') {
    return (
      <Page narrow>
        <Callout
          tone="warning"
          icon={Lock}
          title={state.reason === 'ACCESS_EXPIRED' ? 'Your access to this case has expired' : 'You do not have access to this case'}
          action={
            state.reason === 'ACCESS_EXPIRED' && !requested ? (
              <Button onClick={() => void requestAccess()}>Request access</Button>
            ) : undefined
          }
        >
          {state.reason === 'ACCESS_EXPIRED' ? 'The records are kept (R11). The patient has to allow access again.' : 'Cases are visible only to the assigned doctor.'}
          {requested && <p className="mt-2 font-medium">{requested}</p>}
        </Callout>
      </Page>
    );
  }

  const c = state.data;
  const open = (citation: Citation) => setSource(resolveCitation(c, citation));
  const latestVitals = c.vitals[0];
  const signed = c.status === 'SIGNED';
  const statusPill = signed ? (
    <StatusPill tone="success" icon={BadgeCheck}>
      Signed
    </StatusPill>
  ) : c.status === 'RX_DRAFTED' ? (
    <StatusPill tone="info" icon={FilePenLine}>
      Draft prescription
    </StatusPill>
  ) : (
    <StatusPill tone="neutral">{c.openedAt ? 'In review' : 'New'}</StatusPill>
  );
  const allergies = c.package?.sections.allergies ?? [];
  const accessLeft = new Date(c.accessExpiresAt).getTime() - now;

  return (
    <div className="flex flex-col">
      {/* Sticky case header */}
      <section className="z-20 border-b border-border bg-card md:sticky md:top-14">
        <div className="mx-auto flex max-w-[1600px] flex-col gap-2 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button asChild variant="ghost" size="icon-sm" aria-label="Back to queue">
              <Link href="/doctor">
                <ArrowLeft className="rtl:rotate-180" />
              </Link>
            </Button>
            <h1 className="text-h3 font-semibold">
              {c.patient.name}, <bdi dir="ltr">{c.patient.age}</bdi> <span className="text-body font-normal text-secondary-foreground">{c.patient.sex.toLowerCase()}</span>
            </h1>
            <UrgencyPill urgency={c.urgency} />
            {statusPill}
            <span className="text-small text-secondary-foreground">
              {c.booth.name} · {langMeta(c.patient.language).englishName} · {c.consultMode.replace('_', ' ').toLowerCase()} · {c.isFirstConsult ? 'first consult' : 'follow-up'}
            </span>
            <TranslationStatus lang={c.patient.language} />
            <div className="ms-auto flex flex-wrap items-center gap-2">
              {!c.openedAt && c.slaDueAt ? <Countdown until={c.slaDueAt} label="Response due" /> : c.openedAt ? <span className="text-small text-muted-foreground">Opened {fmtTime(new Date(c.openedAt))} IST</span> : null}
              <Countdown until={c.accessExpiresAt} label="Access" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-small">
            <span className={cn('inline-flex items-center gap-1.5 rounded-md border px-2 py-1', allergies.length ? 'border-emergency-border bg-emergency-bg text-emergency' : 'border-priority-border bg-priority-bg text-priority')}>
              <CircleAlert aria-hidden className="size-4" />
              <b>Allergies:</b> {allergies.length ? allergies.map((a) => a.text).join('; ') : 'not recorded (ask before prescribing)'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 tabular-nums">
              <HeartPulse aria-hidden className="size-4 text-secondary-foreground" />
              {latestVitals ? <VitalsInline v={latestVitals} /> : 'No vitals captured'}
            </span>
          </div>
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 px-4 py-4 pb-36 sm:px-6 sm:pb-28">
        {accessLeft > 0 && accessLeft < 15 * 60_000 && (
          <Callout tone="warning" icon={Lock} title="Your access to this case ends soon">
            Finish now or request more time. Records are kept when access ends (R11).
          </Callout>
        )}
        {signed && (
          <Callout
            tone="success"
            icon={BadgeCheck}
            title="Prescription signed"
            action={
              <>
                <Button variant="secondary" size="sm" onClick={() => setRxOpen(true)}>
                  View prescription
                </Button>
                <Button size="sm" asChild>
                  <Link href="/doctor">
                    Next case <ArrowRight aria-hidden className="rtl:rotate-180" />
                  </Link>
                </Button>
              </>
            }
          >
            The booth has been told to print it and the patient will get a call.
          </Callout>
        )}

        <div className="grid gap-4 xl:grid-cols-12">
          {/* Left: what the patient said, AI summary with sources */}
          <div className="flex flex-col gap-4 xl:col-span-5">
            {c.patientPoints && <PatientPoints data={c.patientPoints} onOpen={open} />}
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>Summary</CardTitle>
                <Badge tone="ai">
                  <Sparkles aria-hidden /> AI-written · check sources
                </Badge>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="text-title">{c.package?.oneLine ?? c.chiefComplaintEn}</p>
                <div className="rounded-md bg-muted p-3">
                  <p className="text-caption font-semibold text-secondary-foreground">Patient&apos;s own words</p>
                  <p lang={c.patient.language.split('-')[0]} className="text-body">
                    “{c.chiefComplaintOriginal}”
                  </p>
                </div>
                {c.package?.highlights.map((h, i) => (
                  <Callout key={i} tone={h.severity === 'CRITICAL' ? 'critical' : h.severity === 'IMPORTANT' ? 'warning' : 'info'} role="status">
                    {h.text}{' '}
                    {h.citations.map((ct, j) => (
                      <CitationChip key={j} citation={ct} n={j + 1} onOpen={open} />
                    ))}
                  </Callout>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Findings</CardTitle>
              </CardHeader>
              <CardContent>
                {c.package ? (
                  <Facts c={c} latestVitals={latestVitals} onOpen={open} />
                ) : (
                  <>
                    <p className="mb-2 text-small text-muted-foreground">No structured summary yet. Patient statements:</p>
                    <ul className="flex flex-col gap-1">
                      {c.utterances
                        .filter((u) => u.speaker === 'PATIENT')
                        .map((u) => (
                          <li key={u.id}>
                            {u.textEn ?? u.textOriginal} <CitationChip citation={{ kind: 'patient_statement', ref: u.id, label: 'Patient said' }} onOpen={open} />
                          </li>
                        ))}
                    </ul>
                  </>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Medical history on record</CardTitle>
              </CardHeader>
              <CardContent>
                {c.history.length === 0 ? (
                  <p className="text-small text-muted-foreground">Nothing recorded.</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {c.history.map((h) => (
                      <li key={h.id} className="flex items-center justify-between gap-2 py-2">
                        <div className="min-w-0">
                          <span className="font-medium">{h.value}</span>{' '}
                          <span className="text-small text-muted-foreground">
                            {h.type.toLowerCase()} · {h.status.toLowerCase()} · {h.source === 'REPORT' ? 'proposed from a report, unconfirmed' : h.source.replace('_', ' ').toLowerCase()}
                          </span>{' '}
                          {h.source === 'REPORT' && h.sourceRef && <CitationChip citation={{ kind: 'report', ref: h.sourceRef, label: 'Source report' }} onOpen={open} />}
                        </div>
                        {h.source === 'REPORT' && (
                          <Button variant="secondary" size="sm" onClick={() => void confirmHistory(h)}>
                            Confirm
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Centre: vitals + reports */}
          <div className="flex flex-col gap-4 xl:col-span-4">
            <Card>
              <CardHeader>
                <CardTitle>Vitals</CardTitle>
              </CardHeader>
              <CardContent>{latestVitals ? <VitalTiles v={latestVitals} /> : <p className="text-small text-muted-foreground">No vitals captured at this visit.</p>}</CardContent>
            </Card>
            <ReportViewer reports={c.reports} />
          </div>

          {/* Right: ask rail + AI considerations (doctor-only, R3) */}
          <div className="flex flex-col gap-4 xl:col-span-3">
            <Card className="flex max-h-[70vh] min-h-96 flex-col overflow-hidden">
              <AskPanel
                caseId={c.id}
                doctorId={c.viewerDoctorId}
                patientLanguage={c.patient.language}
                tab={askTab}
                onTab={(t) => {
                  setAskTab(t);
                  if (t === 'patient') setNewAnswer(false);
                }}
                onOpenCitation={open}
                onPatientAnswer={() => {
                  setNewAnswer(true);
                  toast.success('The patient answered your question');
                }}
              />
            </Card>
            <AIBlock>
              <details>
                <summary className="cursor-pointer text-small font-medium text-secondary-foreground">Show considerations (doctor only, never shown to the patient)</summary>
                {c.considerations && c.considerations.items.length > 0 ? (
                  <ul className="mt-2 flex flex-col gap-2 text-small">
                    {c.considerations.items.map((it, i) => (
                      <li key={i}>
                        <span className="font-semibold">{it.category}</span>: {it.rationale}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-small text-muted-foreground">None available for this case.</p>
                )}
              </details>
            </AIBlock>
          </div>
        </div>
      </div>

      {/* Action bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-1 px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:gap-2 sm:px-6 sm:py-3">
          <Button variant="ghost" onClick={() => setAskTab('ai')} className="px-2 sm:px-4">
            <Sparkles aria-hidden /> Ask AI
          </Button>
          <Button variant="ghost" onClick={() => setAskTab('patient')} className="relative px-2 sm:px-4">
            <MessageCircle aria-hidden /> Ask patient
            {newAnswer && <span className="absolute end-1 top-1 size-2 rounded-full bg-success" aria-label="New answer" />}
          </Button>
          {videoRoom ? (
            <Button variant="ghost" onClick={() => void startVideo()} className="px-2 sm:px-4">
              <Video aria-hidden /> Video on
            </Button>
          ) : (
            <ConfirmDialog
              trigger={
                <Button variant="ghost" className="px-2 sm:px-4">
                  <Video aria-hidden /> Start video
                </Button>
              }
              title="Switch this consult to video?"
              body="Consult mode becomes video. The prescribing rules (R10) are re-checked for video, which allows more medicines."
              confirmLabel="Start video consult"
              onConfirm={async () => {
                await startVideo();
              }}
            />
          )}
          <div className="flex w-full items-center gap-2 sm:ms-auto sm:w-auto">
            <Button variant="secondary" asChild className="hidden sm:inline-flex">
              <Link href="/doctor">Back to queue</Link>
            </Button>
            <Button size="lg" onClick={() => setRxOpen(true)} className="flex-1 sm:flex-none">
              <FilePenLine aria-hidden />
              {signed ? 'View prescription' : c.status === 'RX_DRAFTED' ? 'Continue prescription' : 'Prescribe'}
            </Button>
          </div>
        </div>
      </nav>

      <Sheet open={rxOpen} onOpenChange={() => {}}>
        <SheetContent
          side="end"
          hideClose
          className="w-full gap-0 p-0 sm:w-[min(100vw,62rem)]"
          onInteractOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => e.preventDefault()}
        >
          <SheetTitle className="sr-only">Prescription</SheetTitle>
          <SheetDescription className="sr-only">Dictate, review, preview and sign the prescription.</SheetDescription>
          {rxOpen && <RxEditor caseId={c.id} onClose={() => setRxOpen(false)} onCaseChanged={() => void reload()} onStartVideo={startVideo} />}
        </SheetContent>
      </Sheet>
      {videoRoom && <VideoPanel room={videoRoom} onClose={() => setVideoRoom(null)} />}
      <SourcePanel source={source} onClose={() => setSource(null)} />
    </div>
  );
}

/** What the patient told the booth, as the points they confirmed on screen: read this first. */
function PatientPoints({ data, onOpen }: { data: NonNullable<CaseViewData['patientPoints']>; onOpen: (c: Citation) => void }) {
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>What the patient told us</CardTitle>
        {data.disputed ? (
          <StatusPill tone="priority" icon={CircleAlert}>
            Patient said something was still wrong: check their own words
          </StatusPill>
        ) : data.confirmed ? (
          <StatusPill tone="success" icon={BadgeCheck}>
            Confirmed by the patient
          </StatusPill>
        ) : (
          <StatusPill tone="neutral">Not confirmed</StatusPill>
        )}
      </CardHeader>
      <CardContent>
        <ul className="flex list-disc flex-col gap-1.5 ps-5 text-body">
          {data.points.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
        {data.storyUtteranceId && (
          <p className="mt-3 text-small text-muted-foreground">
            Source: <CitationChip citation={{ kind: 'patient_statement', ref: data.storyUtteranceId, label: "Patient's story" }} onOpen={onOpen} />
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function Page({ children, narrow }: { children: ReactNode; narrow?: boolean }) {
  return <main className={cn('mx-auto w-full px-4 py-8 sm:px-6', narrow ? 'max-w-xl' : 'max-w-[1600px]')}>{children}</main>;
}

function VitalsInline({ v }: { v: VitalsView }) {
  const parts = [
    v.bpSys != null && v.bpDia != null ? `BP ${v.bpSys}/${v.bpDia}` : null,
    v.pulse != null ? `Pulse ${v.pulse}` : null,
    v.spo2 != null ? `SpO₂ ${v.spo2}%` : null,
    v.tempC != null ? formatTempF(v.tempC) : null,
  ].filter(Boolean);
  return <bdi dir="ltr">{parts.join(' · ') || 'No readings'}</bdi>;
}

function VitalTiles({ v }: { v: VitalsView }) {
  const tiles: [string, string | null, string, boolean][] = [
    ['Blood pressure', v.bpSys != null && v.bpDia != null ? `${v.bpSys}/${v.bpDia}` : null, 'mmHg', v.bpSys != null && (v.bpSys >= 140 || v.bpSys < 90)],
    ['Pulse', v.pulse?.toString() ?? null, 'bpm', v.pulse != null && (v.pulse > 100 || v.pulse < 60)],
    ['SpO₂', v.spo2?.toString() ?? null, '%', v.spo2 != null && v.spo2 < 95],
    ['Temperature', v.tempC != null ? String(cToF(v.tempC)) : null, '°F', v.tempC != null && cToF(v.tempC) >= 100],
    ['Weight', v.weightKg?.toString() ?? null, 'kg', false],
  ];
  return (
    <>
      <dl className="grid grid-cols-2 gap-2">
        {tiles.map(([label, value, unit, off]) => (
          <div key={label} className={cn('rounded-md border p-3', off ? 'border-priority-border bg-priority-bg' : 'border-border')}>
            <dt className="text-caption text-secondary-foreground">{label}</dt>
            <dd className="text-h3 font-semibold tabular-nums">
              {value ? (
                <>
                  <bdi dir="ltr">{value}</bdi> <span className="text-small font-normal text-muted-foreground">{unit}</span>
                </>
              ) : (
                <span className="text-body font-normal text-muted-foreground">—</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-caption text-muted-foreground">
        {v.source.toLowerCase()} · {fmtDateTime(new Date(v.capturedAt))} IST
      </p>
    </>
  );
}

function Facts({ c, latestVitals, onOpen }: { c: CaseViewData; latestVitals?: VitalsView; onOpen: (c: Citation) => void }) {
  const sections = SECTIONS.map(([key, title]) => {
    let facts: Fact[] = c.package!.sections[key];
    if (key === 'vitals' && facts.length === 0 && latestVitals) {
      facts = [{ text: 'Captured at the booth (see Vitals)', citations: [{ kind: 'vitals', ref: latestVitals.id, label: 'Captured vitals' }] }];
    }
    return { key, title, facts };
  });
  const filled = sections.filter((s) => s.facts.length > 0);
  const empty = sections.filter((s) => s.facts.length === 0);
  return (
    <div className="flex flex-col divide-y divide-border">
      {filled.map((s) => (
        <div key={s.key} className="py-2 first:pt-0">
          <h3 className="text-small font-semibold text-secondary-foreground">{s.title}</h3>
          <ul className="mt-1 flex flex-col gap-1">
            {s.facts.map((f, i) => (
              <li key={i}>
                {f.text}{' '}
                {f.citations.map((ct, j) => (
                  <CitationChip key={j} citation={ct} n={j + 1} onOpen={onOpen} />
                ))}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {empty.length > 0 && (
        <p className="py-2 text-small text-muted-foreground">
          Not mentioned: {empty.map((s) => s.title.toLowerCase()).join(', ')}.
        </p>
      )}
    </div>
  );
}

function ReportViewer({ reports }: { reports: ReportView[] }) {
  const [idx, setIdx] = useState(0);
  const r = reports[Math.min(idx, reports.length - 1)];
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Reports</CardTitle>
        {r && (
          <Badge tone="ai">
            <Sparkles aria-hidden /> AI summary
          </Badge>
        )}
      </CardHeader>
      <CardContent>
        {!r ? (
          <p className="flex items-center gap-2 text-small text-muted-foreground">
            <FileText aria-hidden className="size-4" /> No reports uploaded.
          </p>
        ) : (
          <>
            {reports.length > 1 && (
              <div className="mb-2 flex flex-wrap gap-1">
                {reports.map((x, i) => (
                  <Button key={x.id} size="sm" variant={i === idx ? 'primary' : 'secondary'} onClick={() => setIdx(i)}>
                    {x.docType}
                  </Button>
                ))}
              </div>
            )}
            {/\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(r.fileUrl) || r.fileUrl.startsWith('data:image/') ? (
              // eslint-disable-next-line @next/next/no-img-element -- uploaded files / data URLs, not static assets
              <img src={r.fileUrl} alt={`${r.docType} report`} className="w-full rounded-md border border-border" />
            ) : (
              <iframe src={r.fileUrl} title={`${r.docType} report`} className="h-80 w-full rounded-md border border-border" />
            )}
            <ul className="mt-2 list-disc ps-5 text-small">
              {summaryLines(r.aiSummary).map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
            <p className="mt-1 text-caption text-muted-foreground">{r.fromThisVisit ? 'Uploaded at this visit' : 'From an earlier visit'} · check the summary against the file.</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
