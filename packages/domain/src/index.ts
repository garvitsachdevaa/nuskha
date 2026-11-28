// @nuskha/domain. Owners: session machine (Dev); routing, calls, followup, prescribing (Abhinav);
// access, consent, radar, audit (Garvit).
export { assignCase, slaSweep, pickDoctor, ACTIVE_STATUSES } from './routing';
export type { DoctorCandidate, SlaSweepResult } from './routing';
export {
  checkItem,
  matchMedicine,
  searchMedicines,
  allMedicineNames,
  mentionedIn,
  guardDictatedDraft,
  draftHash,
  normaliseName,
  PRESCRIBING_RULES,
  MEDICINE_CATALOG,
  FREQUENCY_RE,
  type ConsultMode,
  type CheckResult,
  type Medicine,
  type MedicineMatch,
  type GuardedItem,
  type DroppedItem,
  type DroppedAlternative,
  type HashableItem,
} from './prescribing';
export { auditLog, SYSTEM, type AuditActor } from './audit';
export {
  grantAccess,
  canAccessCase,
  activeGrant,
  revokeAccess,
  requestAccess,
  answerAccessRequest,
  accessHours,
  accessGraceMinutes,
  type AccessRequestScript,
} from './access';
export {
  recordConsent,
  hasConsent,
  type ConsentType,
  type CaptureMethod,
  type RecordConsentInput,
  type ConsentSubject,
} from './consent';
