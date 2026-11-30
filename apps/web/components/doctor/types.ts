// Shapes returned by the doctor APIs (shared by routes and doctor UI components).
import type { CasePackage, Citation, DoctorOnlyConsiderations } from '@nuskha/contracts';

export type Urgency = 'EMERGENCY' | 'PRIORITY' | 'ROUTINE';

export type QueueItem = {
  caseId: string;
  urgency: Urgency;
  status: string;
  chiefComplaint: string;
  specialtyRequired: string;
  patient: { firstName: string; age: number; sex: string; language: string };
  boothName: string;
  assignedAt: string | null;
  slaDueAt: string | null;
  openedAt: string | null;
  accessExpiresAt: string | null;
};

export type DoctorMe = {
  id: string;
  name: string;
  qualification: string;
  registrationNumber: string;
  signatureUrl: string | null;
  specialties: string[];
  available: boolean;
  maxQueue: number;
  onCall: boolean;
};

export type UtteranceView = {
  id: string;
  speaker: string;
  language: string;
  textOriginal: string;
  textEn: string | null;
  audioUrl: string | null;
  createdAt: string;
};

export type VitalsView = {
  id: string;
  bpSys: number | null;
  bpDia: number | null;
  pulse: number | null;
  spo2: number | null;
  tempC: number | null;
  weightKg: number | null;
  source: string;
  capturedAt: string;
};

export type ReportView = {
  id: string;
  fileUrl: string;
  docType: string;
  reportDate: string | null;
  uploadedAt: string;
  /** Free-form AI summary JSON from the report reader (Dev, D6); rendered as text. */
  aiSummary: unknown;
  fromThisVisit: boolean;
};

export type HistoryView = {
  id: string;
  type: string;
  value: string;
  status: string;
  source: 'PATIENT_STATEMENT' | 'REPORT' | 'DOCTOR';
  sourceRef: string | null;
  confirmedByPatient: boolean;
  recordedAt: string;
};

export type CaseView = {
  id: string;
  /** The doctor viewing the case (for the realtime room doctor:<id>). */
  viewerDoctorId: string;
  status: string;
  urgency: Urgency;
  consultMode: string;
  isFirstConsult: boolean;
  specialtyRequired: string;
  chiefComplaintEn: string;
  chiefComplaintOriginal: string;
  createdAt: string;
  slaDueAt: string | null;
  openedAt: string | null;
  accessExpiresAt: string;
  patient: { id: string; name: string; age: number; sex: string; language: string; village: string | null; district: string };
  booth: { name: string; district: string };
  /**
   * What the patient told the booth, as short points they confirmed (or disputed) on screen.
   * Shown to the doctor before everything else. null for cases from before structured intake.
   */
  patientPoints: { points: string[]; confirmed: boolean; disputed: boolean; storyUtteranceId: string | null } | null;
  /** null if the case package is missing or failed validation. */
  package: CasePackage | null;
  /** Doctor-only (R3). Never forwarded to booth/patient/telephony. */
  considerations: DoctorOnlyConsiderations | null;
  vitals: VitalsView[];
  reports: ReportView[];
  history: HistoryView[];
  utterances: UtteranceView[];
};

export type AccessDenied = { error: 'ACCESS_EXPIRED' | 'NO_ACCESS'; reason: 'ACCESS_EXPIRED' | 'NO_ACCESS' };

export type { Citation };

export type KeyNotice = { key: string; feature: string; kind?: 'KEY' | 'PROVIDER' };

/** One cross-question entry (Ask-AI answer or Ask-patient question/answer). */
export type QaItem = {
  id: string;
  kind: 'AI' | 'PATIENT';
  question: string;
  questionLang: string;
  questionEn: string | null;
  /** AI: answer in the doctor's language. PATIENT: the patient's answer in their own language. */
  answer: string | null;
  answerEn: string | null;
  /** AI only: false = "Not in records". */
  available: boolean | null;
  citations: Citation[];
  status: 'answered' | 'sent' | 'patient_left';
  createdAt: string;
  answeredAt: string | null;
};

// ---------------------------------------------------------------------------
// Prescriptions (A4)
// ---------------------------------------------------------------------------
export type RxCheck =
  | { ok: true }
  | { ok: false; reason: 'UNKNOWN_MEDICINE' | 'NOT_ALLOWED_IN_TELECONSULT' }
  | { ok: false; reason: 'NEEDS_VIDEO_OR_FOLLOWUP'; suggestMode: 'VIDEO' };

export type RxItemView = {
  id: string;
  medicineGeneric: string;
  medicineBrand: string | null;
  strength: string | null;
  form: string | null;
  dose: string;
  frequency: string;
  timing: 'BEFORE_FOOD' | 'AFTER_FOOD' | 'ANY';
  durationDays: number;
  instructionsEn: string | null;
  allowedAlternatives: string[];
  category: string | null;
  confirmedByDoctor: boolean;
  unclear: boolean;
  check: RxCheck;
};

export type RxPreview = {
  language: string;
  translationAvailable: boolean;
  source: 'agent' | 'template' | 'template+translate';
  advicePatient: string;
  items: { id: string; instructionsPatient: string }[];
  dangerSignsPatient: string[];
  callSegments: { id: string; text: string }[];
  /** English back-translation of the patient text, for the doctor to check. null = not needed / unavailable. */
  backTranslation: { advice: string; items: { id: string; text: string }[]; dangerSigns: string[] } | null;
  audioUrl: string | null;
  notices: KeyNotice[];
  hash: string;
  generatedAt: string;
};

export type RxView = {
  id: string;
  caseId: string;
  status: 'DRAFT' | 'SIGNED';
  consultMode: 'ASYNC' | 'LIVE_AUDIO' | 'VIDEO';
  isFirstConsult: boolean;
  provisionalDiagnosis: string | null;
  adviceEn: string | null;
  followUpDays: number | null;
  dangerSigns: string[];
  dictationText: string | null;
  dictationAudioUrl: string | null;
  signedAt: string | null;
  items: RxItemView[];
  dropped: { name: string; reason: string }[];
  droppedAlternatives: { medicine: string; alternative: string; reason: string }[];
  preview: RxPreview | null;
  previewStale: boolean;
  doctor: { name: string; qualification: string; registrationNumber: string; hasSignature: boolean };
  rulesVersion: string;
  catalogVersion: string;
};

export type MedicineOption = {
  generic: string;
  brands: string[];
  strengths: string[];
  forms: string[];
  category: string;
  purposeEn: string;
};

export type SignBlocker = { code: string; itemId?: string; detail?: string };
