// D4 verify: a red-flag phrase in mock mode leads to EMERGENCY with a Case urgency EMERGENCY.
// Needs Postgres (pnpm db:up). Skipped automatically when the DB is unreachable.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nuskha/db';
import { handleTurn, type SaveFile } from './index';

const dbUp = await Promise.race([
  prisma.$queryRaw`SELECT 1`.then(() => true),
  new Promise<boolean>((r) => setTimeout(() => r(false), 3000)),
]).catch(() => false);

const tag = `d4test-${Date.now()}`;
const ids = { booth: '', patient: '', session: '' };

// Writes nothing to disk — tests should not leak audio files.
const saveFile: SaveFile = async () => `/api/files/mock-${Math.random().toString(36).slice(2)}.mock`;

beforeAll(async () => {
  if (!dbUp) return;
  process.env.STT_PROVIDER = 'mock';
  process.env.TTS_PROVIDER = 'mock';
  process.env.TRANSLATE_PROVIDER = 'mock';
  process.env.LLM_PROVIDER = 'mock';
  process.env.MOCK_STT_TEXT =
    'chest pain spreading to my left arm and sweating';

  const booth = await prisma.booth.create({
    data: { name: tag, siteType: 'OTHER', state: 'T', district: 'T', lat: 0, lng: 0 },
  });
  const patient = await prisma.patient.create({
    data: { name: tag, age: 45, sex: 'MALE', phone: `99${Date.now().toString().slice(-8)}`, district: 'T', state: 'T' },
  });
  const session = await prisma.boothSession.create({
    data: {
      boothId: booth.id,
      patientId: patient.id,
      language: 'en-IN',
      state: 'CHIEF_COMPLAINT',
    },
  });
  ids.booth = booth.id;
  ids.patient = patient.id;
  ids.session = session.id;
});

afterAll(async () => {
  if (!dbUp || !ids.session) return;
  // assignCase (A1) grants the doctor time-bound access (R11); remove grants before the case.
  await prisma.accessGrant.deleteMany({ where: { case: { sessionId: ids.session } } });
  await prisma.case.deleteMany({ where: { sessionId: ids.session } });
  await prisma.utterance.deleteMany({ where: { sessionId: ids.session } });
  await prisma.consent.deleteMany({ where: { sessionId: ids.session } });
  await prisma.boothSession.deleteMany({ where: { id: ids.session } });
  await prisma.patient.deleteMany({ where: { id: ids.patient } });
  await prisma.booth.deleteMany({ where: { id: ids.booth } });
});

describe.skipIf(!dbUp)('booth-turn emergency path (DB)', () => {
  it('a chest-pain red-flag utterance moves the session to EMERGENCY and creates an EMERGENCY Case', async () => {
    const res = await handleTurn({
      sessionId: ids.session,
      input: { kind: 'voice', audio: Buffer.from([1, 2, 3]), mimeType: 'audio/webm' },
      saveFile,
    });
    expect(res.emergency).toBe(true);
    expect(res.state).toBe('EMERGENCY');

    const refreshed = await prisma.boothSession.findUnique({ where: { id: ids.session } });
    expect(refreshed?.state).toBe('EMERGENCY');
    expect(refreshed?.emergency).toBe(true);

    const c = await prisma.case.findFirst({ where: { sessionId: ids.session } });
    expect(c).not.toBeNull();
    expect(c?.urgency).toBe('EMERGENCY');

    // R2 safety: no ROUTINE case was created.
    const anyRoutine = await prisma.case.findFirst({
      where: { sessionId: ids.session, urgency: 'ROUTINE' },
    });
    expect(anyRoutine).toBeNull();
  });
});
