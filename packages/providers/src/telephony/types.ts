export interface CallSegment { text: string; audioUrl: string }
export interface Gather { kind: 'speech' | 'dtmf' | 'both'; prompt?: CallSegment; timeoutSec?: number }
export interface TelephonyProvider {
  placeCall(args: { callId: string; patientId: string; to: string; language: string }): Promise<void>;
}
