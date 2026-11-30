'use client';
// Cross-questioning rail (A3) inside the case workspace: Ask AI (answers only from case records, with
// numbered citations, else "Not available"; R8) and Ask patient (live via the booth). In-page, never an
// overlay; stays mounted so patient answers arrive in realtime.
import { useCallback, useEffect, useState } from 'react';
import { Check, Clock, MessageCircle, Mic, Phone, Send, Sparkles, Square } from 'lucide-react';
import { LANGS, ROOMS, type LangCode } from '@nuskha/contracts';
import { langMeta } from '@nuskha/i18n/lang-meta';
import { KeyNotSet } from '@/components/KeyNotSet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/controls';
import { useRealtime } from '@/components/useRealtime';
import { fetchJson, type FetchJsonResult } from '@/lib/fetchJson';
import { CitationChip } from './CitationChip';
import { Notice } from './Notice';
import type { Citation, KeyNotice, QaItem } from './types';
import { getJson, sendJson } from './api';
import { useRecorder } from './useRecorder';

export type AskTab = 'ai' | 'patient';

type AskResponse = { item: QaItem; notices: KeyNotice[]; delivery?: 'BOOTH' | 'PATIENT_LEFT' };

const LANG_KEY = 'nuskha.doctorLang';
function initialLang(): LangCode {
  try {
    const v = window.localStorage.getItem(LANG_KEY);
    if (v && (LANGS as readonly string[]).includes(v)) return v as LangCode;
  } catch {
    // storage unavailable
  }
  return 'en-IN';
}

export function AskPanel({
  caseId,
  doctorId,
  patientLanguage,
  tab,
  onTab,
  onOpenCitation,
  onPatientAnswer,
}: {
  caseId: string;
  doctorId: string;
  patientLanguage: string;
  tab: AskTab;
  onTab: (t: AskTab) => void;
  onOpenCitation: (c: Citation) => void;
  onPatientAnswer: () => void;
}) {
  const [items, setItems] = useState<QaItem[]>([]);
  const [lang, setLang] = useState<LangCode>(initialLang);
  const [draft, setDraft] = useState<Record<AskTab, string>>({ ai: '', patient: '' });
  const [busy, setBusy] = useState(false);
  const [aiKeyMissing, setAiKeyMissing] = useState<KeyNotice | null>(null);
  const [speechKeyMissing, setSpeechKeyMissing] = useState<KeyNotice | null>(null);
  const [notices, setNotices] = useState<KeyNotice[]>([]);
  const [error, setError] = useState<string | null>(null);
  const rec = useRecorder();

  const load = useCallback(async () => {
    const r = await getJson<{ items: QaItem[] }>(`/api/doctor/cases/${caseId}/qa`);
    if (r.ok) setItems(r.data.items);
  }, [caseId]);

  useEffect(() => {
    let cancelled = false;
    getJson<{ items: QaItem[] }>(`/api/doctor/cases/${caseId}/qa`).then((r) => {
      if (!cancelled && r.ok) setItems(r.data.items);
    });
    return () => {
      cancelled = true;
    };
  }, [caseId]);

  useRealtime(ROOMS.doctor(doctorId), {
    'patient:answer': (p: { qaId: string; answer: string; answerEn: string }) => {
      setItems((prev) => prev.map((q) => (q.id === p.qaId ? { ...q, answer: p.answer, answerEn: p.answerEn, status: 'answered' } : q)));
      onPatientAnswer();
      void load();
    },
  });

  const chooseLang = (l: LangCode) => {
    setLang(l);
    try {
      window.localStorage.setItem(LANG_KEY, l);
    } catch {
      // ignore
    }
  };

  const handle = (r: FetchJsonResult<AskResponse>, which: AskTab) => {
    if (r.ok) {
      setItems((prev) => [...prev, r.data.item]);
      setNotices(r.data.notices);
      setDraft((d) => ({ ...d, [which]: '' }));
      if (which === 'ai') setAiKeyMissing(null);
      return;
    }
    if ('keyNotSet' in r) {
      if (r.keyNotSet.feature === 'Speech recognition') setSpeechKeyMissing(r.keyNotSet);
      else if (which === 'ai') setAiKeyMissing(r.keyNotSet);
      else setNotices([r.keyNotSet]);
      return;
    }
    setError(`Could not send (${r.error})`);
  };

  const send = async (which: AskTab, text: string) => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    const url = `/api/doctor/cases/${caseId}/${which === 'ai' ? 'ask-ai' : 'ask-patient'}`;
    handle(await sendJson<AskResponse>(url, 'POST', { question: text.trim(), language: lang }), which);
    setBusy(false);
  };

  const toggleRecord = async (which: AskTab) => {
    if (!rec.recording) return rec.start();
    const blob = await rec.stop();
    if (!blob) return;
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append('audio', blob, 'question.webm');
    form.append('language', lang);
    const url = `/api/doctor/cases/${caseId}/${which === 'ai' ? 'ask-ai' : 'ask-patient'}`;
    handle(await fetchJson<AskResponse>(url, { method: 'POST', body: form }), which);
    setBusy(false);
  };

  const askPatientInstead = (q: QaItem) => {
    setDraft((d) => ({ ...d, patient: q.question }));
    onTab('patient');
  };

  const shown = items.filter((q) => (tab === 'ai' ? q.kind === 'AI' : q.kind === 'PATIENT'));

  return (
    <section aria-label="Ask" className="flex min-h-0 flex-1 flex-col">
      <Tabs value={tab} onValueChange={(v) => onTab(v as AskTab)}>
        <TabsList className="w-full px-3">
          <TabsTrigger value="ai">
            <Sparkles aria-hidden /> Ask AI
          </TabsTrigger>
          <TabsTrigger value="patient">
            <MessageCircle aria-hidden /> Ask patient
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <p className="border-b border-border bg-muted px-3 py-2 text-small text-secondary-foreground">
        {tab === 'ai'
          ? 'Answers use only this case’s records, with sources. If it is not recorded you will see “Not available”.'
          : `Your question is translated into ${langMeta(patientLanguage).englishName} and played at the booth.`}
      </p>

      <div className="flex min-h-48 flex-1 flex-col gap-3 overflow-y-auto p-3" aria-live="polite">
        {shown.length === 0 && <p className="text-small text-muted-foreground">No questions yet.</p>}
        {shown.map((q) => (
          <div key={q.id} className="flex flex-col gap-1">
            <p className="ms-auto w-fit max-w-[85%] rounded-lg rounded-ee-sm bg-primary px-3 py-2 text-small text-primary-foreground">{q.question}</p>
            {q.kind === 'AI' ? (
              q.available ? (
                <div className="max-w-[92%] rounded-lg rounded-es-sm border border-border border-s-[3px] border-s-ai bg-card px-3 py-2 text-small">
                  <p className="mb-1 inline-flex items-center gap-1 text-caption font-semibold text-ai">
                    <Sparkles aria-hidden className="size-3" /> AI answer from case records
                  </p>
                  <p>{q.answer}</p>
                  {q.answer !== q.answerEn && q.answerEn && <p className="mt-1 text-caption text-muted-foreground">EN: {q.answerEn}</p>}
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {q.citations.map((c, i) => (
                      <CitationChip key={`${c.ref}-${i}`} citation={c} n={i + 1} onOpen={onOpenCitation} />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="max-w-[92%] rounded-lg border border-dashed border-ink-400 px-3 py-2 text-small">
                  <p className="font-semibold">Not available</p>
                  <p className="text-secondary-foreground">Not found in this case&apos;s records.</p>
                  <Button variant="link" size="sm" className="h-auto min-h-0 px-0" onClick={() => askPatientInstead(q)}>
                    Ask the patient?
                  </Button>
                </div>
              )
            ) : q.status === 'answered' ? (
              <div className="max-w-[92%] rounded-lg bg-success-bg px-3 py-2 text-small">
                <p lang={patientLanguage.split('-')[0]}>{q.answer ?? q.answerEn}</p>
                {q.answerEn && q.answer !== q.answerEn && <p className="mt-1 text-caption text-secondary-foreground">EN: {q.answerEn}</p>}
                <p className="mt-1 inline-flex items-center gap-1 text-caption text-success">
                  <Check aria-hidden className="size-3" /> Answered by the patient
                </p>
              </div>
            ) : q.status === 'sent' ? (
              <p className="inline-flex items-center gap-1 text-caption text-muted-foreground">
                <Clock aria-hidden className="size-3" /> Sent to the booth, waiting for the answer…
              </p>
            ) : (
              <p className="inline-flex items-center gap-1 text-caption text-priority">
                <Phone aria-hidden className="size-3" /> Patient has left the booth: the question goes to them by phone call.
              </p>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2 border-t border-border p-3">
        {tab === 'ai' && aiKeyMissing && <KeyNotSet keyName={aiKeyMissing.key} feature="Ask AI" />}
        {speechKeyMissing && <KeyNotSet keyName={speechKeyMissing.key} feature="Spoken questions (type instead)" />}
        {tab === 'patient' && notices.map((n) => <Notice key={`${n.key}-${n.feature}`} notice={n} suffix=": sent as text only" />)}
        {rec.error && <p className="text-small text-emergency">{rec.error}</p>}
        {error && <p className="text-small text-emergency">{error}</p>}
        <label className="flex items-center gap-2 text-small text-secondary-foreground">
          I&apos;m asking in
          <select value={lang} onChange={(e) => chooseLang(e.target.value as LangCode)} className="h-8 rounded-md border border-input bg-card px-2 text-small">
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {langMeta(l).englishName}
              </option>
            ))}
          </select>
        </label>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send(tab, draft[tab]);
          }}
        >
          <Input
            value={draft[tab]}
            onChange={(e) => setDraft((d) => ({ ...d, [tab]: e.target.value }))}
            placeholder={tab === 'ai' ? 'e.g. Any allergies recorded?' : 'e.g. Does the pain spread to your arm?'}
            disabled={busy || rec.recording}
            maxLength={1000}
            aria-label={tab === 'ai' ? 'Question for the AI' : 'Question for the patient'}
          />
          {rec.supported && (
            <Button
              type="button"
              variant={rec.recording ? 'danger' : 'secondary'}
              size="icon"
              onClick={() => void toggleRecord(tab)}
              disabled={busy}
              aria-label={rec.recording ? 'Stop and send' : 'Speak your question'}
            >
              {rec.recording ? <Square aria-hidden className="fill-current" /> : <Mic aria-hidden />}
            </Button>
          )}
          <Button type="submit" size="icon" disabled={!draft[tab].trim()} loading={busy} aria-label="Send">
            {!busy && <Send aria-hidden />}
          </Button>
        </form>
      </div>
    </section>
  );
}
