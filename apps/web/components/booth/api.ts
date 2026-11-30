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
  body: { type: ConsentType; granted: boolean; capturedVia: 'VOICE' | 'BUTTON' | 'THUMB' | 'OPERATOR_ASSISTED' },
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
  phone?: string;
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

/** A patient found by ABHA number or phone, shown to them to confirm before linking. */
export type FoundPatient = {
  id: string;
  name: string;
  age: number;
  sex: 'MALE' | 'FEMALE' | 'OTHER';
  village: string | null;
  abhaId: string | null;
  conditions: string[];
  medicines: string[];
  allergies: string[];
};

/** Find a patient by a 14-digit ABHA number or a 10-digit phone number (nothing is linked yet). */
export function lookupPatient(id: string, by: { abha: string } | { phone: string }) {
  return fetchJson<{ patients: FoundPatient[] }>(`/api/booth/sessions/${id}/identify`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ ...by, lookup: true }),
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

/** The structured intake's one detailed opening question, in the patient's language. */
export function postOpening(
  id: string,
): Promise<FetchJsonResult<{ text: string; audioUrl: string; state: string }>> {
  return fetchJson(`/api/booth/sessions/${id}/opening`, { method: 'POST' });
}

export type IntakePoints = {
  points: { en: string; patient: string }[];
  confirmed: boolean;
  labels: { title: string; titleEn: string; change: string; changeEn: string };
};

/** The bullet points of what the patient said, for them to confirm or change. */
export function fetchIntakePoints(id: string): Promise<FetchJsonResult<IntakePoints>> {
  return fetchJson(`/api/booth/sessions/${id}/intake-points`);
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

export type VitalsPayload = {
  bpSys?: number;
  bpDia?: number;
  pulse?: number;
  spo2?: number;
  tempC?: number;
  weightKg?: number;
  source?: 'MANUAL' | 'DEVICE';
};

export function postVitals(id: string, body: VitalsPayload & { skipReason?: string }) {
  return fetchJson<{
    ok: true;
    state: string;
    vitalsId?: string;
    skipped?: boolean;
    replyAudioUrl?: string;
    emergency?: boolean;
    caseId?: string | null;
  }>(`/api/booth/sessions/${id}/vitals`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
}

export function readDevice(id: string) {
  return fetchJson<{ ok: true; reading: VitalsPayload }>(`/api/booth/sessions/${id}/vitals`);
}

export type ReportUploadResult = {
  ok: true;
  report: { id: string; fileUrl: string; docType: string };
  summary: {
    docType: 'LAB' | 'PRESCRIPTION' | 'IMAGING' | 'DISCHARGE' | 'OTHER';
    date: string | null;
    findings: string[];
    abnormal: string[];
    medicines: string[];
    unreadable: boolean;
  } | null;
  proposedHistory: { type: 'CONDITION' | 'MEDICATION'; value: string }[];
  keyNotSet?: { key: string; feature: string };
};

export function uploadReport(id: string, file: File) {
  const form = new FormData();
  form.append('file', file);
  return fetchJson<ReportUploadResult>(`/api/booth/sessions/${id}/reports`, {
    method: 'POST',
    body: form,
  });
}

export function reportsDone(id: string) {
  return fetchJson<{ ok: true; state: string }>(`/api/booth/sessions/${id}/reports/done`, {
    method: 'POST',
  });
}

export type ConfirmationLine = {
  id: string;
  field: 'name' | 'age' | 'complaint' | 'symptom' | 'vitals' | 'reports' | 'history' | 'other';
  textEn: string;
  textPatient: string;
  audioUrl: string | null;
};

export function fetchConfirmation(id: string) {
  return fetchJson<{ lines: ConfirmationLine[] }>(`/api/booth/sessions/${id}/confirmation`);
}

export function confirmAll(id: string) {
  return fetchJson<{ ok: true; state: string }>(`/api/booth/sessions/${id}/confirmation`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ confirmed: true }),
  });
}

export function patchConfirmation(
  id: string,
  patch: { id: string; field: ConfirmationLine['field']; valueAfter: string | number },
) {
  return fetchJson<{ ok: true; patched: string }>(`/api/booth/sessions/${id}/confirmation`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ patch }),
  });
}

export function postConfirmationVoice(
  id: string,
  args: { audio: Blob; lineId: string; field: ConfirmationLine['field']; lineEn: string; valueBefore: string },
) {
  const form = new FormData();
  form.append('audio', args.audio, 'correction.webm');
  form.append('lineId', args.lineId);
  form.append('field', args.field);
  form.append('lineEn', args.lineEn);
  form.append('valueBefore', args.valueBefore);
  return fetchJson<{
    ok: true;
    accepted: boolean;
    transcript: string;
    valueAfter?: string;
    newLineEn?: string;
    newLinePatient?: string;
    audioUrl?: string | null;
    rationale?: string;
  }>(`/api/booth/sessions/${id}/confirmation/voice`, { method: 'POST', body: form });
}

export function submitCase(id: string) {
  return fetchJson<{
    ok: true;
    caseId: string;
    urgency: 'EMERGENCY' | 'PRIORITY' | 'ROUTINE';
    specialty: string;
    etaMinutes: number;
    state: string;
  }>(`/api/booth/sessions/${id}/submit`, { method: 'POST' });
}

export function postVoiceDigits(id: string, audio: Blob) {
  const form = new FormData();
  form.append('audio', audio, 'digits.webm');
  return fetchJson<{ ok: true; transcript: string; digits: string; confidence: number }>(
    `/api/booth/sessions/${id}/voice-digits`,
    { method: 'POST', body: form },
  );
}

export function postAnswer(id: string, qaId: string, audio: Blob) {
  const form = new FormData();
  form.append('qaId', qaId);
  form.append('audio', audio, 'answer.webm');
  return fetchJson<{ ok: true; qaId: string; transcript: string; answerEn: string }>(
    `/api/booth/sessions/${id}/answer`,
    { method: 'POST', body: form },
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
