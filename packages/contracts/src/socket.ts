export const ROOMS = {
  booth: (sessionId: string) => `booth:${sessionId}`,
  doctor: (doctorId: string) => `doctor:${doctorId}`,
  phone: (patientId: string) => `phone:${patientId}`,
  gov: 'gov',
} as const;

export type SocketEvents = {
  'case:new': { caseId: string; urgency: 'EMERGENCY' | 'PRIORITY' | 'ROUTINE' };
  'case:sla_nudge': { caseId: string; minutesLeft: number };
  'booth:wait_estimate': { minutes: number };
  'doctor:question': { qaId: string; text: string; audioUrl: string };
  'patient:answer': { qaId: string; answer: string; answerEn: string };
  'rx:ready': { prescriptionId: string; printUrl: string };
  'call:incoming': { callId: string };
  'radar:alert': { alertId: string; district: string; cluster: string };
};
export type SocketEventName = keyof SocketEvents;
