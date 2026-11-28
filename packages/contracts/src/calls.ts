// Shape of one entry in CallLog.responses (written by Abhinav's call engine, A6; read by gov metrics, G10).
// Append one entry per answered gather step.
export type CallResponse = {
  stepId: string; // script step id, e.g. "repeat", "teachback", "teachback2", "optin", "taken"
  kind?: 'speech' | 'dtmf';
  input?: string; // raw digit or transcript (English) — never shown on gov screens
  result: string; // classified answer, e.g. YES | NO | REPEAT | CORRECT | WRONG | UNCLEAR | TAKEN | BETTER | SAME | WORSE | DANGER | STOP
  at: string; // ISO time
};

/** Teach-back steps in RX_EXPLAIN scripts start with this id ("teachback", "teachback2"). */
export const TEACHBACK_STEP_PREFIX = 'teachback';
export const TEACHBACK_RESULTS = ['CORRECT', 'WRONG', 'UNCLEAR'] as const;
