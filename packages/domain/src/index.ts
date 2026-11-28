// @nuskha/domain. Owners: session machine (Dev); routing, calls, followup, prescribing (Abhinav);
// access, consent, radar, audit (Garvit).
export { assignCase } from './routing';
export { auditLog, SYSTEM, type AuditActor } from './audit';
export {
  grantAccess,
  canAccessCase,
  activeGrant,
  revokeAccess,
  requestAccess,
  answerAccessRequest,
  patientAccessList,
  accessHours,
  accessGraceMinutes,
  type AccessRequestScript,
} from './access';
export {
  doctorRows,
  boothRows,
  govMetrics,
  startOfTodayIST,
  median,
  isSlaBreach,
  teachBackOutcome,
  countsByDay,
  istDateKey,
  ACTIVE_CASE_STATUSES,
  type DoctorRow,
  type BoothRow,
  type GovMetrics,
} from './gov-stats';
export { verifyPrescription, type VerifiedRx } from './verify';
export {
  patientProfile,
  patientToday,
  markReminderTaken,
  patientHistory,
  patientReminderPlans,
  setPlanActive,
  moveReminderSlot,
  bookingSlots,
  createAppointment,
  upcomingAppointments,
  BOOKING_TIMES,
  NOT_SURE,
  type TodayItem,
} from './patient';
export { istHHMM, istAt, isHHMM, DAY, MINUTE } from './time';
export {
  recordRadarEvent,
  detectAlerts,
  radarCells,
  radarConfig,
  updateAlertStatus,
  allowedAlertTransitions,
  ageBandOf,
  areaCodeOf,
  isRadarCluster,
  type RadarCell,
} from './radar';
export {
  recordConsent,
  hasConsent,
  type ConsentType,
  type CaptureMethod,
  type RecordConsentInput,
  type ConsentSubject,
} from './consent';
