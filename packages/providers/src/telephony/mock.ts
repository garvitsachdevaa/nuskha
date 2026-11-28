import type { TelephonyProvider } from './types';
import { emitRealtime } from '../realtime';

/** The phone simulator: rings /dev/phone/<patientId> over realtime. Needs no key. */
export const mockTelephony: TelephonyProvider = {
  async placeCall({ callId, patientId }) {
    await emitRealtime(`phone:${patientId}`, 'call:incoming', { callId });
  },
};
