// Video consult room (A8 stretch). VIDEO_PROVIDER=mock (default): no external service, the doctor sees
// a local camera preview. VIDEO_PROVIDER=jitsi: a hosted Jitsi Meet room. VERIFY privacy/terms before
// real patient use (public meet.jit.si rooms are not a medical-grade service).
import { createHmac } from 'node:crypto';

export type VideoProvider = 'mock' | 'jitsi';
export type VideoRoom = { provider: VideoProvider; roomName: string; roomUrl: string | null };

export const videoProvider = (): VideoProvider => (process.env.VIDEO_PROVIDER === 'jitsi' ? 'jitsi' : 'mock');

/** Unguessable, stable room name per case (HMAC of the case id with the server secret). */
export function roomFor(caseId: string): VideoRoom {
  const secret = process.env.AUTH_SECRET || 'dev-only-insecure-secret-change-me-000000';
  const roomName = `nuskha-${createHmac('sha256', secret).update(`video:${caseId}`).digest('hex').slice(0, 24)}`;
  const provider = videoProvider();
  const base = (process.env.JITSI_BASE_URL || 'https://meet.jit.si').replace(/\/$/, '');
  return { provider, roomName, roomUrl: provider === 'jitsi' ? `${base}/${roomName}` : null };
}
