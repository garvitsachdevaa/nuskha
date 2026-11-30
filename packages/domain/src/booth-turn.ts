import { prisma } from '@nuskha/db';
import type { LangCode, UtteranceResponse } from '@nuskha/contracts';
import { providers, translateForPatient, translateLinesForPatient } from '@nuskha/providers';
import { boothText } from '@nuskha/i18n';
import {
  evaluateRedFlags,
  categoriesFor,
  categoriesMentionedIn,
  specialtyFor,
  type Flag,
  type HistoryLite,
  type PlannedQuestion,
} from '@nuskha/clinical';
import {
  parseAnswer,
  runConsiderationsWithRationale,
  runRedflagAgent,
  runStructuredIntake,
  STRUCTURED_INTAKE_OPENING_EN,
} from '@nuskha/agents';
import { assignCase } from './routing';
import { assertTransition, type State } from './session-machine';
import { readContext, type BoothContext } from './booth-context';

/** Most follow-up questions after the patient's one-go story. Usually the agent asks fewer. */
const MAX_FOLLOWUPS = Math.max(0, Number(process.env.INTAKE_MAX_FOLLOWUPS ?? '3'));
/** How many times the patient may correct the points before the booth moves on. */
const MAX_CORRECTIONS = 3;

export type SaveFile = (buf: Buffer, ext: string, folder?: string) => Promise<string>;

export type TurnInput =
  | { kind: 'voice'; audio: Buffer; mimeType: string }
  | { kind: 'tap'; answer: 'YES' | 'NO' | number | string };

export type HandleTurnArgs = {
  sessionId: string;
  input: TurnInput;
  saveFile: SaveFile;
};

const EMERGENCY_REPLY_EN =
  'Please stay seated. Help is being called now. The helper will call 108.';
const CONTINUE_TO_VITALS_EN =
  'Thank you. The helper will now check your blood pressure and temperature.';
const MIN_SAFE_LANG: LangCode = 'en-IN';

/** Resolve every piece of state we need before deciding how to respond. */
async function loadSession(sessionId: string) {
  const session = await prisma.boothSession.findUnique({
    where: { id: sessionId },
    include: {
      patient: { include: { history: true } },
      vitals: { orderBy: { capturedAt: 'desc' }, take: 1 },
    },
  });
  if (!session) throw new Error(`Booth session ${sessionId} not found`);
  const ctx = readContext(session.context);
  const lang = (session.language ?? MIN_SAFE_LANG) as LangCode;
  const history: HistoryLite[] =
    session.patient?.history.map((h) => ({
      key: `${h.type}:${h.value}`,
      recordedAt: h.recordedAt,
      status: h.status,
    })) ?? [];
  return { session, ctx, lang, history };
}

async function transcribePatient(
  audio: Buffer,
  mimeType: string,
  lang: LangCode,
): Promise<{ textOriginal: string; sttConfidence: number }> {
  const r = await providers.stt().stt(audio, { mimeType, language: lang });
  return { textOriginal: r.text, sttConfidence: r.confidence };
}

async function toEnglish(text: string, lang: LangCode): Promise<string> {
  if (lang === 'en-IN') return text;
  return providers.translate().translate(text, { from: lang, to: 'en-IN' });
}

/** The patient the booth is talking to: their sex and age shape the translation (gendered verbs). */
type Who = { sex?: 'MALE' | 'FEMALE' | 'OTHER'; age?: number } | undefined;

/** What the booth says to the patient, in their language: meaning kept, respectful, right gender. */
async function fromEnglish(text: string, lang: LangCode, who: Who): Promise<string> {
  if (lang === 'en-IN') return text;
  return translateForPatient(text, { to: lang, context: { kind: 'reply', ...(who ? { addressee: who } : {}) } });
}

async function speakReply(
  textEn: string,
  lang: LangCode,
  saveFile: SaveFile,
  who?: Who,
): Promise<{ replyText: string; replyAudioUrl: string }> {
  const replyText = await fromEnglish(textEn, lang, who);
  const tts = await providers.tts().tts(replyText, { language: lang });
  const ext = tts.mimeType.includes('mpeg') ? 'mp3' : tts.mimeType.includes('ogg') ? 'ogg' : 'wav';
  const replyAudioUrl = await saveFile(tts.audio, ext, 'audio');
  return { replyText, replyAudioUrl };
}

async function saveUtterance(opts: {
  sessionId: string;
  speaker: 'PATIENT' | 'AI';
  language: LangCode;
  textOriginal: string;
  textEn?: string;
  audioUrl?: string;
  sttConfidence?: number;
}): Promise<string> {
  const u = await prisma.utterance.create({
    data: {
      sessionId: opts.sessionId,
      speaker: opts.speaker,
      language: opts.language,
      textOriginal: opts.textOriginal,
      textEn: opts.textEn ?? null,
      audioUrl: opts.audioUrl ?? null,
      sttConfidence: opts.sttConfidence ?? null,
    },
    select: { id: true },
  });
  return u.id;
}

async function patientHistoryText(sessionId: string): Promise<string> {
  const rows = await prisma.utterance.findMany({
    where: { sessionId, speaker: 'PATIENT' },
    orderBy: { createdAt: 'asc' },
    select: { textEn: true, textOriginal: true },
  });
  return rows.map((r) => r.textEn ?? r.textOriginal).join(' | ');
}

async function updateContext(sessionId: string, ctx: BoothContext): Promise<void> {
  await prisma.boothSession.update({
    where: { id: sessionId },
    data: { context: ctx as unknown as object },
  });
}

async function setState(sessionId: string, from: State, to: State): Promise<void> {
  assertTransition(from, to);
  await prisma.boothSession.update({ where: { id: sessionId }, data: { state: to } });
}

function pickEmergencySpecialty(ctx: BoothContext): string {
  const symptoms = ctx.symptomJson?.symptoms?.map((s) => s.name.toLowerCase()).join(' ') ?? '';
  if (/chest/.test(symptoms)) return 'Cardiology';
  return specialtyFor('GENERAL');
}

export type EmergencyCite = {
  kind: 'patient_statement' | 'report' | 'vitals' | 'history';
  ref: string;
  label: string;
};

/**
 * Enter the emergency state (R2). Flips the session, writes a minimal cited Case,
 * and routes to an on-call doctor via assignCase. Accepts a citation from any source
 * (utterance, vitals row, report, history) so vitals-triggered and voice-triggered
 * emergencies share the same plumbing.
 */
export async function enterEmergency(opts: {
  sessionId: string;
  ctx: BoothContext;
  flags: Flag[];
  cite: EmergencyCite | null;
  chiefComplaintEn?: string;
  reply: { textEn: string; lang: LangCode; saveFile: SaveFile; who?: Who };
  currentState: State;
}): Promise<{ replyText: string; replyAudioUrl: string; caseId: string | null }> {
  const ctxNext: BoothContext = {
    ...opts.ctx,
    flags: [
      ...opts.ctx.flags,
      ...opts.flags.map((f) => ({ ruleId: f.ruleId, label: f.label, action: f.action })),
    ],
  };
  await prisma.boothSession.update({
    where: { id: opts.sessionId },
    data: {
      emergency: true,
      state: 'EMERGENCY',
      context: ctxNext as unknown as object,
    },
  });

  // Create the minimal cited CasePackage. Every fact needs ≥ 1 citation (R8).
  let caseId: string | null = null;
  const session = await prisma.boothSession.findUnique({
    where: { id: opts.sessionId },
    select: { patientId: true },
  });
  if (session?.patientId && opts.cite) {
    const specialty = pickEmergencySpecialty(ctxNext);
    const oneLine = `EMERGENCY: ${opts.flags.map((f) => f.label).join('; ')}`.slice(0, 240);
    const complaint = opts.chiefComplaintEn?.slice(0, 500) ?? opts.cite.label.slice(0, 500);
    const pkg = {
      oneLine,
      highlights: opts.flags.map((f) => ({
        severity: 'CRITICAL' as const,
        text: f.label,
        citations: [opts.cite!],
      })),
      sections: {
        symptoms: [],
        history: [],
        medicines: [],
        allergies: [],
        vitals: [],
        reports: [],
      },
      specialty: { name: specialty, confidence: 0.5 },
    };
    // Idempotent: a repeat red-flag on an already-emergency session must not crash
    // on the Case.sessionId unique constraint. Upsert to the EMERGENCY shape.
    const upserted = await prisma.case.upsert({
      where: { sessionId: opts.sessionId },
      create: {
        sessionId: opts.sessionId,
        patientId: session.patientId,
        chiefComplaintEn: complaint,
        chiefComplaintOriginal: complaint,
        symptomJson: (opts.ctx.symptomJson ?? { symptoms: [], associated: [], negatives: [] }) as unknown as object,
        package: pkg as unknown as object,
        specialtyRequired: specialty,
        urgency: 'EMERGENCY',
        status: 'SUBMITTED',
      },
      update: {
        urgency: 'EMERGENCY',
        package: pkg as unknown as object,
        specialtyRequired: specialty,
      },
      select: { id: true, assignedDoctorId: true },
    });
    caseId = upserted.id;
    // Only attempt routing when the case isn't already assigned to someone.
    if (!upserted.assignedDoctorId) {
      await assignCase(caseId).catch((e) => {
        console.warn('[booth-turn] assignCase failed:', (e as Error).message);
      });
    }
  }

  const { replyText, replyAudioUrl } = await speakReply(
    opts.reply.textEn,
    opts.reply.lang,
    opts.reply.saveFile,
    opts.reply.who,
  );
  await saveUtterance({
    sessionId: opts.sessionId,
    speaker: 'AI',
    language: opts.reply.lang,
    textOriginal: replyText,
    textEn: opts.reply.textEn,
    audioUrl: replyAudioUrl,
  });
  return { replyText, replyAudioUrl, caseId };
}

type PendingQuestion = NonNullable<BoothContext['pendingQuestion']>;

const CORRECTION_QUESTION_EN = 'What should I change? Please tell me what is wrong, and the correct details.';
const POINTS_INTRO_EN = 'Thank you for explaining. This is what I understood. Please check these points.';
/** Said when the agent gives no (or an unsafe) warm reply to the story. */
const DEFAULT_ACK_EN = 'Thank you for telling me.';
const POINTS_ASK_EN = 'Is everything correct? If something is wrong, press Change.';
const DISPUTED_REPLY_EN =
  'Thank you. The doctor will also listen to your own words. The helper will now check your blood pressure and temperature.';

function patientCtxOf(session: { patient: { sex: string; age: number } | null }) {
  return session.patient
    ? { sex: session.patient.sex as 'MALE' | 'FEMALE' | 'OTHER', age: session.patient.age }
    : undefined;
}

function toPending(q: PlannedQuestion): PendingQuestion {
  return {
    id: q.id,
    textEn: q.textEn,
    answerType: q.answerType,
    ...(q.confirmOnly ? { confirmOnly: true } : {}),
    ...(q.historyKey ? { historyKey: q.historyKey } : {}),
    ...(q.choices ? { choices: q.choices } : {}),
    ...(q.category ? { category: q.category } : {}),
    ...(q.source ? { source: q.source } : {}),
  };
}

/** The story plus every follow-up answer and correction, as one narrative for the final pass. */
function narrativeOf(ctx: BoothContext): string {
  const parts = [ctx.intake?.storyEn ?? ''];
  for (const a of ctx.followUpAnswers ?? []) {
    parts.push(a.id === '__correction__' ? `Correction from the patient: ${a.answerEn}` : `Asked: ${a.questionEn} Patient answered: ${a.answerEn}`);
  }
  return parts.filter(Boolean).join('\n');
}

/**
 * One combined read-back of the key details (R6) as bullet points, instead of one read-back per
 * field. Translates the points for the screen; the spoken text reads them out for non-readers.
 */
async function pointsReadBack(ctx: BoothContext, lang: LangCode, leadEn = '', who?: Who): Promise<BoothContext> {
  const points = ctx.intake?.points ?? [];
  if (!ctx.intake || points.length === 0) return ctx;
  let pointsPatient = points;
  if (lang !== 'en-IN') {
    try {
      // All points in one go, as facts the patient said ("No vomiting" stays a fact, never an order).
      pointsPatient = await translateLinesForPatient(points, { to: lang, context: { kind: 'points', ...(who ? { addressee: who } : {}) } });
    } catch (e) {
      console.warn('[booth-turn] translating points failed; showing English:', (e as Error).message);
    }
  }
  const spoken = points.map((p, i) => `${i + 1}. ${p}.`).join(' ');
  return {
    ...ctx,
    intake: { ...ctx.intake, pointsPatient },
    readBack: { field: 'summary', valueEn: points.join('\n'), textEn: `${leadEn ? `${leadEn} ` : ''}${POINTS_INTRO_EN} ${spoken} ${POINTS_ASK_EN}` },
  };
}

/**
 * Close the intake: when the patient added anything after their story (follow-ups or a correction),
 * re-extract once from the whole narrative so the doctor's record and the read-back include it.
 */
async function finishIntake(ctx: BoothContext, loaded: { lang: LangCode; history: HistoryLite[]; patient?: { sex?: 'MALE' | 'FEMALE' | 'OTHER'; age?: number } }): Promise<BoothContext> {
  const next: BoothContext = { ...ctx, pendingQuestion: undefined, followUpQueue: [] };
  const intake = next.intake;
  if (!intake) return next;
  if ((next.followUpAnswers ?? []).length > 0) {
    const r = await runStructuredIntake({
      narrativeEn: narrativeOf(next),
      ...(loaded.patient ? { patient: loaded.patient } : {}),
      history: loaded.history,
      maxFollowUps: 0,
    });
    if (r.source === 'agent') {
      next.symptomJson = r.symptomJson;
      next.intake = {
        ...intake,
        history: r.history,
        medicines: r.medicines,
        allergies: r.allergies,
        points: r.points.length ? r.points : intake.points,
      };
    }
  }
  return pointsReadBack(next, loaded.lang, '', loaded.patient);
}

/**
 * One patient utterance → one AI reply. Handles STT, translation, red flags,
 * state advancement, TTS and persistence. Framework-agnostic: the route supplies
 * `saveFile`.
 *
 * Structured intake: the patient answers ONE detailed opening question with their whole story.
 * A single agent call turns it into the doctor's record plus at most INTAKE_MAX_FOLLOWUPS
 * follow-ups for details that truly matter. After those, one combined read-back (R6) and
 * the booth moves on to vitals. Red flags still run on every utterance (R2).
 */
export async function handleTurn(args: HandleTurnArgs): Promise<UtteranceResponse> {
  const { sessionId, input, saveFile } = args;
  const loaded = await loadSession(sessionId);
  const { ctx, lang } = loaded;
  const session = loaded.session;
  const patient = patientCtxOf(session);

  // Session already terminal — EMERGENCY / END are post-questionnaire.
  // Acknowledge quietly so retried taps don't re-run the whole pipeline and double-create
  // a Case (unique on sessionId) or walk a dead state machine.
  if (session.state === 'EMERGENCY' || session.state === 'END') {
    return {
      transcript: input.kind === 'voice' ? '' : String(input.answer),
      replyText: '',
      replyAudioUrl: '',
      state: session.state,
      emergency: session.state === 'EMERGENCY',
    };
  }

  // 1. Resolve patient text (STT + translate, or tap payload).
  let textOriginal: string;
  let textEn: string;
  let sttConfidence = 1;
  let patientAudioUrl: string | undefined;

  if (input.kind === 'voice') {
    patientAudioUrl = await saveFile(input.audio, 'webm', 'audio');
    const r = await transcribePatient(input.audio, input.mimeType, lang);
    textOriginal = r.textOriginal;
    sttConfidence = r.sttConfidence;
    // Silent/noisy clip → ask the patient to repeat rather than running the whole turn
    // on an empty string (Sarvam translate 400s on empty input).
    if (!textOriginal.trim()) {
      const sorryEn = 'Sorry, I could not hear you. Please press and speak again.';
      const { replyText, replyAudioUrl } = await speakReply(sorryEn, lang, saveFile, patient);
      await saveUtterance({ sessionId, speaker: 'AI', language: lang, textOriginal: replyText, textEn: sorryEn, audioUrl: replyAudioUrl });
      return { transcript: '', replyText, replyAudioUrl, state: session.state };
    }
    textEn = await toEnglish(textOriginal, lang);
  } else {
    textOriginal = String(input.answer);
    textEn = textOriginal;
  }

  const patientUttId = await saveUtterance({
    sessionId,
    speaker: 'PATIENT',
    language: lang,
    textOriginal,
    textEn,
    ...(patientAudioUrl ? { audioUrl: patientAudioUrl } : {}),
    sttConfidence,
  });

  // 2. Red flags on all patient text so far (R2). A YES to a follow-up only means something
  //    with the question attached ("yes" to "does it spread to your arm?"), so add it here.
  const pending = ctx.readBack ? undefined : ctx.pendingQuestion;
  const pendingParsed =
    pending && pending.answerType === 'YES_NO'
      ? await parseAnswer({ question: pending.textEn, answerType: 'YES_NO', answerText: textEn }).catch(() => ({ kind: 'UNCLEAR' as const }))
      : null;
  let allText = await patientHistoryText(sessionId);
  if (pending && pendingParsed?.kind === 'YES') allText += ` | Patient answered yes to: ${pending.textEn}`;
  const latestVitals = session.vitals[0];
  const vitalsInput = latestVitals
    ? {
        ...(latestVitals.bpSys !== null ? { bpSys: latestVitals.bpSys } : {}),
        ...(latestVitals.bpDia !== null ? { bpDia: latestVitals.bpDia } : {}),
        ...(latestVitals.pulse !== null ? { pulse: latestVitals.pulse } : {}),
        ...(latestVitals.spo2 !== null ? { spo2: latestVitals.spo2 } : {}),
        ...(latestVitals.tempC !== null ? { tempC: latestVitals.tempC } : {}),
        ...(latestVitals.weightKg !== null ? { weightKg: latestVitals.weightKg } : {}),
      }
    : undefined;
  const ruleFlags: Flag[] = evaluateRedFlags(allText, vitalsInput);

  // The story turn: start the structured intake now, in parallel with the red-flag agent, to cut
  // the patient's wait. If a red flag fires, the intake result is simply not used (R2 unchanged).
  const storyIntake =
    session.state === 'CHIEF_COMPLAINT' && !ctx.readBack
      ? (() => {
          const mentioned = categoriesMentionedIn(textEn);
          return runStructuredIntake({
            narrativeEn: textEn,
            ...(patient ? { patient } : {}),
            categories: mentioned,
            history: loaded.history,
            asked: ctx.askedQuestionIds,
            maxFollowUps: MAX_FOLLOWUPS,
          }).then((intake) => ({ intake, mentioned }));
        })()
      : null;

  // The LLM redflag agent can only ADD flags — never remove them.
  let agentExtras: { label: string; evidence: string }[] = [];
  try {
    agentExtras = await runRedflagAgent(allText, ruleFlags.map((f) => f.label));
  } catch (e) {
    console.warn('[booth-turn] redflag agent failed:', (e as Error).message);
  }
  const allFlags: Flag[] = [
    ...ruleFlags,
    ...agentExtras.map((f) => ({ ruleId: 'AGENT', label: f.label, evidence: f.evidence })),
  ];

  if (allFlags.length > 0) {
    void storyIntake?.catch(() => undefined); // not needed any more; never leave it unhandled
    const emergency = await enterEmergency({
      sessionId,
      ctx,
      flags: allFlags,
      cite: {
        kind: 'patient_statement',
        ref: patientUttId,
        label: `Patient said: "${(pending && pendingParsed?.kind === 'YES' ? `yes to "${pending.textEn}"` : textEn).slice(0, 120)}"`,
      },
      chiefComplaintEn: ctx.intake?.storyEn ?? textEn,
      reply: { textEn: EMERGENCY_REPLY_EN, lang, saveFile, who: patient },
      currentState: session.state,
    });
    const teleManas = allFlags.some((f) => f.action === 'TELE_MANAS');
    return {
      transcript: textOriginal,
      replyText: emergency.replyText,
      replyAudioUrl: emergency.replyAudioUrl,
      state: 'EMERGENCY',
      emergency: true,
      ...(teleManas ? ({ readBack: { field: 'tele_manas', text: 'Tele-MANAS 14416' } } as const) : {}),
    };
  }

  // 3. Decide the reply.
  let ctxNext: BoothContext = ctx;
  let replyEn = 'Thank you.';
  let newState: State = session.state;
  let readBackResponse: UtteranceResponse['readBack'] | undefined;
  const reply = async (): Promise<UtteranceResponse> => {
    await updateContext(sessionId, ctxNext);
    const { replyText, replyAudioUrl } = await speakReply(replyEn, lang, saveFile, patient);
    await saveUtterance({ sessionId, speaker: 'AI', language: lang, textOriginal: replyText, textEn: replyEn, audioUrl: replyAudioUrl });
    return {
      transcript: textOriginal,
      replyText,
      replyAudioUrl,
      state: newState,
      ...(readBackResponse ? { readBack: readBackResponse } : {}),
    };
  };
  const toVitals = async (from: State, en: string) => {
    await setState(sessionId, from, 'VITALS');
    newState = 'VITALS';
    replyEn = en;
  };
  const askReadBack = (rb: NonNullable<BoothContext['readBack']>) => {
    ctxNext.readBack = rb;
    replyEn = rb.textEn;
    readBackResponse = { text: rb.textEn, field: rb.field };
  };

  // 3a. A read-back is waiting for YES / NO.
  if (ctx.readBack) {
    const yn = await parseAnswer({ question: ctx.readBack.textEn, answerType: 'YES_NO', answerText: textEn });
    ctxNext = { ...ctx, readBack: undefined };

    if (ctx.readBack.field !== 'summary') {
      // Legacy single-field read-back.
      replyEn = yn.kind === 'YES' ? 'Thank you.' : `Sorry, please say ${ctx.readBack.field} again.`;
      return reply();
    }

    const intake = ctx.intake ?? { storyEn: '', history: [], medicines: [], allergies: [], points: ctx.readBack.valueEn.split('\n'), source: 'fallback' as const, corrections: 0, repeats: 0 };
    if (yn.kind === 'YES') {
      ctxNext.intake = { ...intake, confirmed: true };
      await toVitals(session.state, CONTINUE_TO_VITALS_EN);
      return reply();
    }
    if (yn.kind === 'NO') {
      if (intake.corrections >= MAX_CORRECTIONS) {
        // Still not right after one correction: move on; the doctor hears the patient's own words.
        ctxNext.intake = { ...intake, disputed: true };
        await toVitals(session.state, DISPUTED_REPLY_EN);
        return reply();
      }
      ctxNext.intake = { ...intake, corrections: intake.corrections + 1 };
      // "No, it is 5 days, not 3" already carries the correction: use it straight away.
      const correction = textEn.replace(/^\s*(no|nahi|nahin|kaadu|wrong|galat)\b[\s,.!-]*/i, '').trim();
      if (correction.split(/\s+/).filter(Boolean).length >= 3) {
        ctxNext.followUpAnswers = [...(ctx.followUpAnswers ?? []), { id: '__correction__', questionEn: CORRECTION_QUESTION_EN, answerEn: correction }];
        ctxNext = await finishIntake(ctxNext, { lang, history: loaded.history, ...(patient ? { patient } : {}) });
        if (ctxNext.readBack) askReadBack(ctxNext.readBack);
        else await toVitals(session.state, CONTINUE_TO_VITALS_EN);
        return reply();
      }
      ctxNext.pendingQuestion = { id: '__correction__', textEn: CORRECTION_QUESTION_EN, answerType: 'TEXT', source: 'generated' };
      replyEn = CORRECTION_QUESTION_EN;
      return reply();
    }
    // Unclear: ask the same read-back once more, then move on.
    if (intake.repeats >= 1) {
      await toVitals(session.state, CONTINUE_TO_VITALS_EN);
      return reply();
    }
    ctxNext.intake = { ...intake, repeats: intake.repeats + 1 };
    askReadBack(ctx.readBack);
    return reply();
  }

  // 3b. The patient's story: one structured pass.
  if (session.state === 'CHIEF_COMPLAINT' && storyIntake) {
    const { intake, mentioned } = await storyIntake;

    const fromSymptoms = intake.symptomJson.symptoms
      .flatMap((s) => categoriesFor(s.name))
      .concat(intake.symptomJson.associated.flatMap((a) => categoriesFor(a)));
    let categories = Array.from(new Set([...fromSymptoms, ...mentioned]));
    if (categories.length === 0) {
      try {
        categories = (await runConsiderationsWithRationale(textEn)).map((it) => it.category);
      } catch (e) {
        console.warn('[booth-turn] considerations agent failed:', (e as Error).message);
      }
    }
    if (categories.length === 0) categories = ['GENERAL'];

    ctxNext = {
      ...ctx,
      ...(intake.source === 'agent' ? { symptomJson: intake.symptomJson } : {}),
      categories,
      intake: {
        storyEn: textEn,
        storyUtteranceId: patientUttId,
        history: intake.history,
        medicines: intake.medicines,
        allergies: intake.allergies,
        points: intake.points,
        source: intake.source,
        corrections: 0,
        repeats: 0,
      },
      followUpQueue: intake.followUps.map(toPending),
      followUpAnswers: [],
      pendingQuestion: undefined,
    };

    // CHIEF_COMPLAINT → REDFLAG_CHECK → ADAPTIVE_QUESTIONS (red flags already passed).
    await setState(sessionId, session.state, 'REDFLAG_CHECK');
    await setState(sessionId, 'REDFLAG_CHECK', 'ADAPTIVE_QUESTIONS');
    newState = 'ADAPTIVE_QUESTIONS';

    // A warm reply to the story first, so the patient feels heard, then the first question.
    const ack = intake.acknowledgementEn || DEFAULT_ACK_EN;
    const first = ctxNext.followUpQueue?.shift();
    if (first) {
      ctxNext.pendingQuestion = first;
      replyEn = `${ack} ${first.textEn}`;
    } else if (intake.points.length) {
      ctxNext = await pointsReadBack(ctxNext, lang, ack, patient);
      if (ctxNext.readBack) askReadBack(ctxNext.readBack);
    } else {
      await toVitals('ADAPTIVE_QUESTIONS', CONTINUE_TO_VITALS_EN);
    }
    return reply();
  }

  // 3c. A follow-up (or the correction) was answered.
  if (session.state === 'ADAPTIVE_QUESTIONS') {
    const q = ctx.pendingQuestion;
    ctxNext = { ...ctx, pendingQuestion: undefined };
    if (q) {
      ctxNext.askedQuestionIds = Array.from(new Set([...(ctx.askedQuestionIds ?? []), q.id]));
      const answerEn =
        pendingParsed && (pendingParsed.kind === 'YES' || pendingParsed.kind === 'NO')
          ? `${pendingParsed.kind === 'YES' ? 'Yes' : 'No'} (${textEn})`
          : textEn;
      ctxNext.followUpAnswers = [...(ctx.followUpAnswers ?? []), { id: q.id, questionEn: q.textEn, answerEn }];
    }
    const queue = [...(ctxNext.followUpQueue ?? [])];
    const next = q && q.id !== '__correction__' ? queue.shift() : undefined;
    ctxNext.followUpQueue = queue;
    if (next) {
      ctxNext.pendingQuestion = next;
      replyEn = `Thank you. ${next.textEn}`;
      return reply();
    }
    ctxNext = await finishIntake(ctxNext, { lang, history: loaded.history, ...(patient ? { patient } : {}) });
    if (ctxNext.readBack) askReadBack(ctxNext.readBack);
    else await toVitals(session.state, CONTINUE_TO_VITALS_EN);
    return reply();
  }

  // Any other state: acknowledge and defer to the operator panel.
  replyEn = 'Thank you. Please tap on the screen to continue.';
  return reply();
}

/**
 * The single detailed opening question for the structured intake, in the patient's language.
 * Spoken once when the conversation starts; later calls return the same prompt (idempotent).
 */
const OPENING_KEY = 'booth.talk.openingStory';
/** Translations of the opening for languages without a hand-written one, made once per language. */
const openingCache = new Map<string, Promise<string>>();

/** The opening question in the patient's language: hand-written if we have it, else translated once. */
export async function openingText(lang: LangCode): Promise<string> {
  const own = boothText(lang, OPENING_KEY);
  if (lang === 'en-IN' || own !== boothText('en-IN', OPENING_KEY)) return own;
  let pending = openingCache.get(lang);
  if (!pending) {
    pending = translateForPatient(STRUCTURED_INTAKE_OPENING_EN, { to: lang, context: { kind: 'reply' } });
    openingCache.set(lang, pending);
    pending.catch(() => openingCache.delete(lang)); // a failed translation is retried next time
  }
  return pending;
}

export async function openingPrompt(args: {
  sessionId: string;
  saveFile: SaveFile;
}): Promise<{ text: string; audioUrl: string; state: string }> {
  const session = await prisma.boothSession.findUnique({
    where: { id: args.sessionId },
    select: { state: true, language: true, patient: { select: { sex: true, age: true } } },
  });
  if (!session) throw new Error(`Booth session ${args.sessionId} not found`);
  const lang = (session.language ?? MIN_SAFE_LANG) as LangCode;
  const existing = await prisma.utterance.findFirst({
    where: { sessionId: args.sessionId, speaker: 'AI', textEn: STRUCTURED_INTAKE_OPENING_EN },
    select: { textOriginal: true, audioUrl: true },
  });
  if (existing) return { text: existing.textOriginal, audioUrl: existing.audioUrl ?? '', state: session.state };
  if (session.state !== 'CHIEF_COMPLAINT') return { text: '', audioUrl: '', state: session.state };
  // A fixed script, not an AI call per visit: the same text every time, so its audio is made once per
  // language and then reused (instant). Hand-written for en/hi/te; other languages translated once.
  const replyText = await openingText(lang);
  const tts = await providers.tts().tts(replyText, { language: lang });
  const ext = tts.mimeType.includes('mpeg') ? 'mp3' : tts.mimeType.includes('ogg') ? 'ogg' : 'wav';
  const replyAudioUrl = await args.saveFile(tts.audio, ext, 'audio');
  await saveUtterance({
    sessionId: args.sessionId,
    speaker: 'AI',
    language: lang,
    textOriginal: replyText,
    textEn: STRUCTURED_INTAKE_OPENING_EN,
    audioUrl: replyAudioUrl,
  });
  return { text: replyText, audioUrl: replyAudioUrl, state: session.state };
}
