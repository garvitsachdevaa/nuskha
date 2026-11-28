'use client';
// Typed booth API client. Every call returns a FetchJsonResult<T> so screens can
// render <KeyNotSet .../> directly on a 503.
import type { LangCode, UtteranceResponse } from '@nuskha/contracts';
import { fetchJson, type FetchJsonResult } from '@/lib/fetchJson';

const JSON_HEADERS = { 'content-type': 'application/json' };

export type SessionCreate = { id: string; state: string };

export function createSession(): Promise<FetchJsonResult<SessionCreate>> {
  return fetchJson<SessionCreate>('/api/booth/sessions', { method: 'POST' });
}

export function setLanguage(
  id: string,
  language: LangCode,
): Promise<FetchJsonResult<{ ok: true; state: string; language: LangCode }>> {
  return fetchJson(`/api/booth/sessions/${id}/language`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ language }),
  });
}

export type ConsentType = 'DATA' | 'SHARE_DOCTOR' | 'CALLS' | 'RADAR' | 'VIDEO';

export function postConsent(
  id: string,
  body: { type: ConsentType; granted: boolean; capturedVia: 'VOICE' | 'BUTTON' | 'THUMB' },
) {
  return fetchJson<{
    ok: true;
    state: string;
    ended?: boolean;
    granted?: { DATA: boolean; SHARE_DOCTOR: boolean };
  }>(`/api/booth/sessions/${id}/consent`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
}

export type IdentifyBody = {
  phone: string;
  patientId?: string;
  name?: string;
  age?: number;
  sex?: 'MALE' | 'FEMALE' | 'OTHER';
  forWhom?: 'SELF' | 'FAMILY';
  confirmed?: boolean;
};

export type IdentifyChoices = { choices: { id: string; name: string; age: number }[] };
export type IdentifyLinked = { ok: true; state: string; patientId: string };

export function postIdentify(
  id: string,
  body: IdentifyBody,
): Promise<FetchJsonResult<IdentifyLinked | IdentifyChoices>> {
  return fetchJson(`/api/booth/sessions/${id}/identify`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
}

export function postUtteranceAudio(id: string, audio: Blob): Promise<FetchJsonResult<UtteranceResponse>> {
  const form = new FormData();
  form.append('audio', audio, 'utterance.webm');
  return fetchJson<UtteranceResponse>(`/api/booth/sessions/${id}/utterance`, {
    method: 'POST',
    body: form,
  });
}

export function postTap(
  id: string,
  answer: 'YES' | 'NO' | number | string,
): Promise<FetchJsonResult<UtteranceResponse>> {
  return fetchJson<UtteranceResponse>(`/api/booth/sessions/${id}/tap`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ answer }),
  });
}

export function postEmergency(
  id: string,
  reason?: string,
): Promise<FetchJsonResult<{ ok: true; state: string; emergency: true }>> {
  return fetchJson(`/api/booth/sessions/${id}/emergency`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(reason ? { reason } : {}),
  });
}

export function postPatientLeft(id: string) {
  return fetchJson<{ ok: true; sessionId: string; caseUpdated: boolean }>(
    `/api/booth/sessions/${id}/patient-left`,
    { method: 'POST' },
  );
}

/** Minimal status shape we care about on the kiosk. */
export type BoothStatus = {
  keys: { key: string; feature: string; set: boolean }[];
  database: 'connected' | 'not connected';
  demoMode: boolean;
};

export function fetchStatus() {
  return fetchJson<BoothStatus>('/api/status');
}

export function hasSpeechKey(s: BoothStatus): boolean {
  return s.keys.some(
    (k) => (k.key === 'SARVAM_API_KEY' || k.key === 'OPENAI_API_KEY') && k.set,
  );
}
