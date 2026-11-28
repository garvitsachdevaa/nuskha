// Doctor voice clone (A8 stretch, R14). Off by default: needs VOICE_CLONE_ENABLED=true (or
// config/app.json "voiceCloneEnabled": true), ELEVENLABS_API_KEY, and the doctor's recorded consent.
// Calls still begin with "This is Nuskha's automated assistant…" (the disclosure never changes).
// VERIFY the ElevenLabs "add voice" API in their current docs before use.
import { isKeySet, requireKey } from '@nuskha/providers';
import appConfig from '../../../../../../config/app.json';

export const VOICE_CONSENT_VERSION = 'voice_clone.v1';
export const VOICE_CONSENT_TEXT =
  'I consent to Nuskha creating an AI copy of my voice from this recording. It will be used only to read out ' +
  'prescriptions I have signed, to my own patients. Calls will still say they are from an automated assistant. ' +
  'I can withdraw this at any time, and the voice copy will then be deleted.';

const BASE = 'https://api.elevenlabs.io/v1';

export function voiceCloneEnabled(): boolean {
  return process.env.VOICE_CLONE_ENABLED === 'true' || (appConfig as { voiceCloneEnabled?: boolean }).voiceCloneEnabled === true;
}
export const voiceKeySet = () => isKeySet('ELEVENLABS_API_KEY');

/** Instant voice clone from one recording. Throws KeyNotSetError without ELEVENLABS_API_KEY. */
export async function createVoice(name: string, audio: Blob): Promise<string> {
  const key = requireKey('ELEVENLABS_API_KEY', 'Doctor voice clone');
  const form = new FormData();
  form.append('name', name);
  form.append('description', 'Nuskha doctor voice (consented). Used only for that doctor\'s signed prescriptions.');
  form.append('files', audio, 'consent-recording.webm');
  const r = await fetch(`${BASE}/voices/add`, { method: 'POST', headers: { 'xi-api-key': key }, body: form });
  if (!r.ok) throw new Error(`ElevenLabs add voice ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const body = (await r.json()) as { voice_id?: string };
  if (!body.voice_id) throw new Error('ElevenLabs add voice: no voice_id in response');
  return body.voice_id;
}

/** Best effort: delete the cloned voice at ElevenLabs when consent is withdrawn. */
export async function deleteVoice(voiceId: string): Promise<boolean> {
  if (!voiceKeySet()) return false;
  try {
    const r = await fetch(`${BASE}/voices/${encodeURIComponent(voiceId)}`, {
      method: 'DELETE',
      headers: { 'xi-api-key': requireKey('ELEVENLABS_API_KEY', 'Doctor voice clone') },
    });
    return r.ok;
  } catch {
    return false;
  }
}

/** The voice to use for this doctor's explanation calls, or undefined (standard voice). */
export function doctorVoice(d: { voiceCloneConsent: boolean; voiceId: string | null }): string | undefined {
  return voiceCloneEnabled() && voiceKeySet() && d.voiceCloneConsent && d.voiceId ? d.voiceId : undefined;
}
