'use client';
import { useCallback, useEffect, useState } from 'react';
import { LANGS, LANG_NAMES, ROOMS, type LangCode } from '@nuskha/contracts';
import { KeyNotSet } from '@/components/KeyNotSet';
import { Notice } from './Notice';
import { useRealtime } from '@/components/useRealtime';
import { fetchJson, type FetchJsonResult } from '@/lib/fetchJson';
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

/**
 * Cross-questioning panel (A3): Ask AI (answers only from case records, with citations; R8) and
 * Ask patient (live via the booth). Stays mounted while hidden so patient answers arrive in realtime.
 */
export function AskPanel({
  caseId,
  doctorId,
  patientLanguage,
  open,
  tab,
  onTab,
  onClose,
  onOpenCitation,
  onPatientAnswer,
}: {
  caseId: string;
  doctorId: string;
  patientLanguage: string;
  open: boolean;
  tab: AskTab;
  onTab: (t: AskTab) => void;
  onClose: () => void;
  onOpenCitation: (c: Citation) => void;
  onPatientAnswer: () => void;
}) {
  const [items, setItems] = useState<QaItem[]>([]);
  // Rendered only client-side (after the case loads), so reading localStorage here is safe.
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

  // Dev's booth emits patient:answer to this doctor's room when the patient replies.
  useRealtime(ROOMS.doctor(doctorId), {
    'patient:answer': (p: { qaId: string; answer: string; answerEn: string }) => {
      setItems((prev) =>
        prev.map((q) => (q.id === p.qaId ? { ...q, answer: p.answer, answerEn: p.answerEn, status: 'answered' } : q)),
      );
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
      // A spoken question without a speech key, or Ask-AI without an LLM/translation key.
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
    <aside
      aria-hidden={!open}
      className={`fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l bg-white shadow-2xl transition-transform ${
        open ? 'translate-x-0' : 'pointer-events-none translate-x-full'
      }`}
    >
      <div className="flex items-center justify-between border-b px-4 py-2">
        <div className="flex gap-1" role="tablist">
          {(['ai', 'patient'] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => onTab(t)}
              className={`rounded px-3 py-1 text-sm font-semibold ${tab === t ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
            >
              {t === 'ai' ? 'Ask AI' : 'Ask patient'}
            </button>
          ))}
        </div>
        <button aria-label="Close" onClick={onClose} className="text-gray-500 hover:text-gray-900">
          ✕
        </button>
      </div>

      <p className="border-b bg-gray-50 px-4 py-2 text-xs text-gray-600">
        {tab === 'ai'
          ? 'Answers come only from this case’s records, with sources. If it isn’t recorded, you’ll see “Not in records”.'
          : `Your question is translated to ${LANG_NAMES[patientLanguage as LangCode] ?? patientLanguage} and played at the booth.`}
      </p>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {shown.length === 0 && <p className="text-sm text-gray-400">No questions yet.</p>}
        {shown.map((q) => (
          <div key={q.id} className="space-y-1">
            <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-blue-600 px-3 py-2 text-sm text-white">{q.question}</p>
            {q.kind === 'AI' ? (
              q.available ? (
                <div className="max-w-[90%] rounded-lg bg-gray-100 px-3 py-2 text-sm">
                  <p>{q.answer}</p>
                  {q.answer !== q.answerEn && q.answerEn && <p className="mt-1 text-xs text-gray-500">EN: {q.answerEn}</p>}
                  <div className="mt-1 flex flex-wrap gap-1">
                    {q.citations.map((c) => (
                      <button
                        key={c.ref}
                        onClick={() => onOpenCitation(c)}
                        className="rounded-full border border-blue-200 bg-white px-2 py-0.5 text-xs text-blue-800 hover:bg-blue-50"
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="max-w-[90%] rounded-lg border border-dashed border-gray-300 px-3 py-2 text-sm">
                  <p className="font-medium text-gray-700">Not in records.</p>
                  <button onClick={() => askPatientInstead(q)} className="mt-1 text-sm font-semibold text-blue-700 hover:underline">
                    Ask the patient?
                  </button>
                </div>
              )
            ) : q.status === 'answered' ? (
              <div className="max-w-[90%] rounded-lg bg-green-50 px-3 py-2 text-sm">
                <p lang={patientLanguage}>{q.answer ?? q.answerEn}</p>
                {q.answerEn && q.answer !== q.answerEn && <p className="mt-1 text-xs text-gray-600">EN: {q.answerEn}</p>}
                <p className="mt-1 text-xs text-green-700">✓ answered by the patient</p>
              </div>
            ) : q.status === 'sent' ? (
              <p className="text-xs text-gray-500">⏳ Sent to the booth, waiting for the answer…</p>
            ) : (
              <p className="text-xs text-amber-700">📞 Patient has left the booth: the question goes to them by phone call.</p>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-2 border-t p-3">
        {tab === 'ai' && aiKeyMissing && <KeyNotSet keyName={aiKeyMissing.key} feature="Ask AI" />}
        {speechKeyMissing && <KeyNotSet keyName={speechKeyMissing.key} feature="Spoken questions (type instead)" />}
        {tab === 'patient' &&
          notices.map((n) => <Notice key={`${n.key}-${n.feature}`} notice={n} suffix=": sent as text only" />)}
        {rec.error && <p className="text-xs text-red-700">{rec.error}</p>}
        {error && <p className="text-xs text-red-700">{error}</p>}
        <div className="flex items-center gap-2 text-xs text-gray-600">
          I&apos;m asking in
          <select value={lang} onChange={(e) => chooseLang(e.target.value as LangCode)} className="rounded border px-1 py-0.5">
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {LANG_NAMES[l]}
              </option>
            ))}
          </select>
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send(tab, draft[tab]);
          }}
        >
          <input
            value={draft[tab]}
            onChange={(e) => setDraft((d) => ({ ...d, [tab]: e.target.value }))}
            placeholder={tab === 'ai' ? 'e.g. Any allergies recorded?' : 'e.g. Does the pain spread to your arm?'}
            className="flex-1 rounded border px-3 py-2 text-sm"
            disabled={busy || rec.recording}
            maxLength={1000}
          />
          {rec.supported && (
            <button
              type="button"
              onClick={() => void toggleRecord(tab)}
              disabled={busy}
              title={rec.recording ? 'Stop and send' : 'Speak your question'}
              className={`rounded px-3 text-sm ${rec.recording ? 'animate-pulse bg-red-600 text-white' : 'border'}`}
            >
              {rec.recording ? '■' : '🎤'}
            </button>
          )}
          <button type="submit" disabled={busy || !draft[tab].trim()} className="rounded bg-blue-700 px-3 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? '…' : 'Send'}
          </button>
        </form>
      </div>
    </aside>
  );
}
