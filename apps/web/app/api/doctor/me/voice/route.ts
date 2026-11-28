import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { withKeyHandling } from '@/lib/api';
import { audit } from '@/lib/audit';
import { saveFile } from '@/lib/storage';
import { requireDoctor } from '../../_lib/doctor-auth';
import {
  createVoice,
  deleteVoice,
  voiceCloneEnabled,
  voiceKeySet,
  VOICE_CONSENT_TEXT,
  VOICE_CONSENT_VERSION,
} from '../../_lib/voice-clone';

export const dynamic = 'force-dynamic';

const MIN_BYTES = 40 * 1024; // ~30 s of compressed speech; the UI asks for 60–120 s
const MAX_BYTES = 12 * 1024 * 1024;

async function status(doctorId: string) {
  const d = await prisma.doctor.findUniqueOrThrow({ where: { id: doctorId }, select: { voiceCloneConsent: true, voiceId: true } });
  return {
    enabled: voiceCloneEnabled(),
    keySet: voiceKeySet(),
    consent: d.voiceCloneConsent,
    hasVoice: !!d.voiceId,
    consentText: VOICE_CONSENT_TEXT,
    consentVersion: VOICE_CONSENT_VERSION,
  };
}

// GET /api/doctor/me/voice: voice clone status (flag, key, consent).
export const GET = withKeyHandling(async () => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  return NextResponse.json(await status(auth.doctorId));
});

// POST /api/doctor/me/voice  multipart { audio, consent: "yes", consentVersion }
// R14: only with the doctor's explicit, recorded consent. The recording is kept as the consent record.
export const POST = withKeyHandling(async (req: Request) => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  if (!voiceCloneEnabled()) return NextResponse.json({ error: 'FEATURE_DISABLED' }, { status: 403 });
  const form = await req.formData().catch(() => null);
  if (form?.get('consent') !== 'yes' || form?.get('consentVersion') !== VOICE_CONSENT_VERSION) {
    return NextResponse.json({ error: 'CONSENT_REQUIRED' }, { status: 400 });
  }
  const audio = form.get('audio');
  if (!(audio instanceof Blob) || audio.size < MIN_BYTES) return NextResponse.json({ error: 'RECORDING_TOO_SHORT' }, { status: 400 });
  if (audio.size > MAX_BYTES) return NextResponse.json({ error: 'RECORDING_TOO_LARGE' }, { status: 400 });

  const doctor = await prisma.doctor.findUniqueOrThrow({ where: { id: auth.doctorId }, select: { name: true, voiceId: true } });
  const voiceId = await createVoice(`Nuskha ${doctor.name}`, audio); // KeyNotSetError → 503 KEY_NOT_SET
  const recordingUrl = await saveFile(Buffer.from(await audio.arrayBuffer()), 'webm', 'voice-consent');
  if (doctor.voiceId && doctor.voiceId !== voiceId) await deleteVoice(doctor.voiceId);
  await prisma.doctor.update({ where: { id: auth.doctorId }, data: { voiceId, voiceCloneConsent: true } });
  await audit(auth.session, 'doctor.voice_clone.consent', 'Doctor', auth.doctorId, { consentVersion: VOICE_CONSENT_VERSION, recordingUrl });
  return NextResponse.json(await status(auth.doctorId));
});

// DELETE /api/doctor/me/voice: withdraw consent → stop using and delete the voice copy.
export const DELETE = withKeyHandling(async () => {
  const auth = await requireDoctor();
  if (auth instanceof Response) return auth;
  const d = await prisma.doctor.findUniqueOrThrow({ where: { id: auth.doctorId }, select: { voiceId: true } });
  const deleted = d.voiceId ? await deleteVoice(d.voiceId) : false;
  await prisma.doctor.update({ where: { id: auth.doctorId }, data: { voiceId: null, voiceCloneConsent: false } });
  await audit(auth.session, 'doctor.voice_clone.withdrawn', 'Doctor', auth.doctorId, { providerDeleted: deleted });
  return NextResponse.json(await status(auth.doctorId));
});
