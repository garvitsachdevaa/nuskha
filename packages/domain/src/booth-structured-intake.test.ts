// Structured intake at the booth: one detailed opening question, the patient's whole story, a few
// follow-ups that matter, one combined read-back (R6), then vitals. Red flags still run on every
// answer, including a YES to a follow-up (R2). Needs Postgres; skipped when the DB is unreachable.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@nuskha/db';
import { handleTurn, openingPrompt, type SaveFile } from './index';

const dbUp = await Promise.race([
  prisma.$queryRaw`SELECT 1`.then(() => true),
  new Promise<boolean>((r) => setTimeout(() => r(false), 3000)),
]).catch(() => false);

const tag = `sitest-${Date.now()}`;
const created = { booth: '', patient: '', sessions: [] as string[] };
const saveFile: SaveFile = async () => `/api/files/mock-${Math.random().toString(36).slice(2)}.mock`;

async function newSession(): Promise<string> {
  const s = await prisma.boothSession.create({
    data: { boothId: created.booth, patientId: created.patient, language: 'en-IN', state: 'CHIEF_COMPLAINT' },
  });
  created.sessions.push(s.id);
  return s.id;
}
const tap = (sessionId: string, answer: string) => handleTurn({ sessionId, input: { kind: 'tap', answer }, saveFile });

beforeAll(async () => {
  if (!dbUp) return;
  for (const k of ['STT_PROVIDER', 'TTS_PROVIDER', 'TRANSLATE_PROVIDER', 'LLM_PROVIDER']) process.env[k] = 'mock';
  delete process.env.INTAKE_MAX_FOLLOWUPS;
  const booth = await prisma.booth.create({ data: { name: tag, siteType: 'OTHER', state: 'T', district: 'T', lat: 0, lng: 0 } });
  const patient = await prisma.patient.create({
    data: { name: tag, age: 52, sex: 'MALE', phone: `98${Date.now().toString().slice(-8)}`, district: 'T', state: 'T' },
  });
  created.booth = booth.id;
  created.patient = patient.id;
});

afterAll(async () => {
  if (!dbUp || !created.booth) return;
  const where = { sessionId: { in: created.sessions } };
  await prisma.accessGrant.deleteMany({ where: { case: where } });
  await prisma.case.deleteMany({ where });
  await prisma.utterance.deleteMany({ where });
  await prisma.boothSession.deleteMany({ where: { id: { in: created.sessions } } });
  await prisma.patient.deleteMany({ where: { id: created.patient } });
  await prisma.booth.deleteMany({ where: { id: created.booth } });
});

describe.skipIf(!dbUp)('structured intake at the booth (DB)', () => {
  it('speaks one detailed opening question, once', async () => {
    const id = await newSession();
    const a = await openingPrompt({ sessionId: id, saveFile });
    const b = await openingPrompt({ sessionId: id, saveFile });
    expect(a.text).toMatch(/all in one go/);
    expect(b.text).toBe(a.text);
    expect(await prisma.utterance.count({ where: { sessionId: id, speaker: 'AI' } })).toBe(1);
  });

  it('story → at most 3 follow-ups → one read-back → vitals', async () => {
    const id = await newSession();
    let r = await tap(id, 'I have chest burning for three days, it gets worse after food');
    expect(r.state).toBe('ADAPTIVE_QUESTIONS');
    expect(r.readBack).toBeUndefined();
    // The patient is heard first: a warm reply to the story, then the first question.
    expect(r.replyText).toMatch(/^Thank you for telling me\. .*that must be uncomfortable\. \S/);
    let followUps = 1;
    while (!r.readBack && r.state === 'ADAPTIVE_QUESTIONS' && followUps < 10) {
      r = await tap(id, 'No');
      if (!r.readBack) {
        followUps++;
        expect(r.replyText).toMatch(/^Thank you\. /);
      }
    }
    expect(followUps).toBeLessThanOrEqual(3);
    expect(r.readBack?.field).toBe('summary');
    // The read-back reads out short points, not the patient's story word for word.
    expect(r.replyText).toMatch(/This is what I understood/);
    expect(r.replyText).toMatch(/1\. Chest burning for 3 days\./);

    r = await tap(id, 'YES');
    expect(r.state).toBe('VITALS');

    const s = await prisma.boothSession.findUniqueOrThrow({ where: { id } });
    const ctx = s.context as {
      symptomJson?: { symptoms: { name: string }[] };
      followUpAnswers?: unknown[];
      intake?: { points: string[]; confirmed?: boolean; storyUtteranceId?: string };
    };
    expect(ctx.symptomJson?.symptoms[0]?.name).toBe('chest burning');
    expect(ctx.followUpAnswers?.length).toBe(followUps);
    expect(ctx.intake?.points).toEqual(['Chest burning for 3 days', 'Worse after food']);
    expect(ctx.intake?.confirmed).toBe(true);
    expect(ctx.intake?.storyUtteranceId).toBeTruthy();
  });

  it('a "no" that carries the correction is used straight away, then re-confirmed', async () => {
    const id = await newSession();
    let r = await tap(id, 'I have chest burning for three days');
    while (!r.readBack && r.state === 'ADAPTIVE_QUESTIONS') r = await tap(id, 'No');
    r = await tap(id, 'No, it has been five days, not three');
    expect(r.readBack?.field).toBe('summary');
    r = await tap(id, 'YES');
    expect(r.state).toBe('VITALS');
    const s = await prisma.boothSession.findUniqueOrThrow({ where: { id } });
    const ctx = s.context as { followUpAnswers?: { id: string; answerEn: string }[] };
    expect(ctx.followUpAnswers?.some((a) => a.id === '__correction__' && /five days/.test(a.answerEn))).toBe(true);
  });

  it('"Change something" asks what to change, shows the points again, and stops after 3 rounds', async () => {
    const id = await newSession();
    let r = await tap(id, 'I have chest burning for three days');
    while (!r.readBack && r.state === 'ADAPTIVE_QUESTIONS') r = await tap(id, 'No');
    for (let round = 1; round <= 3; round++) {
      r = await tap(id, 'NO');
      expect(r.readBack).toBeUndefined();
      expect(r.replyText).toMatch(/What should I change/);
      r = await tap(id, `It started ${round} days ago and comes at night`);
      expect(r.readBack?.field).toBe('summary');
    }
    r = await tap(id, 'NO');
    expect(r.state).toBe('VITALS');
    const s = await prisma.boothSession.findUniqueOrThrow({ where: { id } });
    expect((s.context as { intake?: { disputed?: boolean } }).intake?.disputed).toBe(true);
  });

  it('YES to a safety follow-up ("spreads to your arm?") is a red flag: emergency (R2)', async () => {
    const id = await newSession();
    const r1 = await tap(id, 'I have chest heaviness since this morning');
    expect(r1.state).toBe('ADAPTIVE_QUESTIONS');
    expect(r1.replyText).toMatch(/arm/);
    const r2 = await tap(id, 'Yes');
    expect(r2.emergency).toBe(true);
    expect(r2.state).toBe('EMERGENCY');
  });
});
