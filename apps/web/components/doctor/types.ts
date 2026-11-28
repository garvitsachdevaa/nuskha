// Shapes returned by the doctor APIs (shared by routes and doctor UI components).
import type { CasePackage, Citation, DoctorOnlyConsiderations } from '@nuskha/contracts';

export type Urgency = 'EMERGENCY' | 'PRIORITY' | 'ROUTINE';

export type QueueItem = {
  caseId: string;
  urgency: Urgency;
  status: string;
  chiefComplaint: string;
  specialtyRequired: string;
  patient: { firstName: string; age: number };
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
