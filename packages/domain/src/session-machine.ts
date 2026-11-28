export type State =
  | 'IDLE'
  | 'LANGUAGE_SELECT'
  | 'CONSENT'
  | 'IDENTIFY'
  | 'CHIEF_COMPLAINT'
  | 'REDFLAG_CHECK'
  | 'ADAPTIVE_QUESTIONS'
  | 'VITALS'
  | 'REPORT_UPLOAD'
  | 'CONFIRMATION'
  | 'CASE_SUBMITTED'
  | 'WAITING_FOR_DOCTOR'
  | 'LIVE_CONSULT'
  | 'RX_READY'
  | 'FOLLOWUP_OPT_IN'
  | 'END'
  | 'EMERGENCY';

const NEXT: Partial<Record<State, State[]>> = {
  IDLE: ['LANGUAGE_SELECT'],
  LANGUAGE_SELECT: ['CONSENT'],
  CONSENT: ['IDENTIFY', 'END'],
  IDENTIFY: ['CHIEF_COMPLAINT'],
  CHIEF_COMPLAINT: ['REDFLAG_CHECK'],
  REDFLAG_CHECK: ['ADAPTIVE_QUESTIONS'],
  ADAPTIVE_QUESTIONS: ['VITALS'],
  VITALS: ['REPORT_UPLOAD'],
  REPORT_UPLOAD: ['CONFIRMATION'],
  CONFIRMATION: ['CASE_SUBMITTED'],
  CASE_SUBMITTED: ['WAITING_FOR_DOCTOR'],
  WAITING_FOR_DOCTOR: ['LIVE_CONSULT', 'RX_READY'],
  LIVE_CONSULT: ['RX_READY', 'WAITING_FOR_DOCTOR'],
  RX_READY: ['FOLLOWUP_OPT_IN', 'END'],
  FOLLOWUP_OPT_IN: ['END'],
};

/** R2: an emergency must be reachable from any non-terminal state. */
export function canTransition(from: State, to: State): boolean {
  if (to === 'EMERGENCY') return from !== 'END';
  return NEXT[from]?.includes(to) ?? false;
}

export function assertTransition(from: State, to: State): void {
  if (!canTransition(from, to)) throw new Error(`Illegal transition ${from} → ${to}`);
}
