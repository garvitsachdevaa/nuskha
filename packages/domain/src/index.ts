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
export {
  buildRxExplainSteps,
  buildDoctorQuestionSteps,
  buildAccessRequestSteps,
  teachbackTarget,
  walk,
  nextStepId,
  classifyDigit,
  classifySpeech,
  readScript,
  placeCall,
  getTurn,
  declineCall,
  respond,
  startRxExplainCall,
  startDoctorQuestionCall,
  startAccessRequestCall,
  sweepCalls,
  fileSpeaker,
  phrasesFor,
  CALL_PHRASES,
  MAX_ATTEMPTS,
  type Seg,
  type Step,
  type Expect,
  type Outcome,
  type Effect,
  type CallScriptDoc,
  type Speak,
  type TurnView,
  type RespondInput,
  type StartResult,
} from './calls';
export {
  createPlanFromPrescription,
  planReminders,
  checkinDaysFor,
  buildReminderSteps,
  buildCheckinSteps,
  fireReminder,
  fireCheckin,
  reminderSweep,
  checkinSweep,
  nextCheckinDay,
  missedCount,
  dangerSigns,
  inQuietHours,
  istDayStart,
  atIst,
  FOLLOWUP_PHRASES,
  type PlanItem,
} from './followup';
export { canTransition, assertTransition, type State } from './session-machine';
export { emptyContext, readContext, type BoothContext } from './booth-context';
export { handleTurn, enterEmergency } from './booth-turn';
export type { TurnInput, HandleTurnArgs, SaveFile, EmergencyCite } from './booth-turn';
export {
  buildCaseBundle,
  clusterFromSymptoms,
  ageBand,
  isoWeek,
  recordRadarEvent,
  verifyCitations,
  toBoothSafe,
  type RadarCluster,
  type BuildPackageResult,
} from './case-packaging';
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
export {
  resolveBoothStrings,
  resolveConsentText,
  pickFromTree,
  type ResolvedTree,
  type StringTree,
} from './i18n-resolve';
