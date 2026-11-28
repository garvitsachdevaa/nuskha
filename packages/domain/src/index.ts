// @nuskha/domain. Owners: session machine (Dev); routing, calls, followup, prescribing (Abhinav);
// access, consent, radar, audit (Garvit).
export { assignCase } from './routing';
export { canTransition, assertTransition, type State } from './session-machine';
export { emptyContext, readContext, type BoothContext } from './booth-context';
export { handleTurn, enterEmergency } from './booth-turn';
export type { TurnInput, HandleTurnArgs, SaveFile } from './booth-turn';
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
