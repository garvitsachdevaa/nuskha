import { prisma } from '@nuskha/db';
import type { LangCode, UtteranceResponse } from '@nuskha/contracts';
import { providers } from '@nuskha/providers';
import {
  evaluateRedFlags,
  categoriesFor,
  specialtyFor,
  type Flag,
  type HistoryLite,
  type PlannedQuestion,
} from '@nuskha/clinical';
import {
  parseAnswer,
  planNextQuestion,
  runConsiderationsWithRationale,
  runIntake,
  runRedflagAgent,
} from '@nuskha/agents';
import { assignCase } from './routing';
import { assertTransition, type State } from './session-machine';
import { readContext, type BoothContext } from './booth-context';

const STT_CONFIDENCE_THRESHOLD = Number(process.env.STT_CONFIDENCE_THRESHOLD ?? '0.7');
const MAX_QUESTIONS = Number(process.env.MAX_QUESTIONS ?? '12');
const HISTORY_SKIP_MONTHS = Number(process.env.HISTORY_SKIP_MONTHS ?? '12');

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

async function fromEnglish(text: string, lang: LangCode): Promise<string> {
  if (lang === 'en-IN') return text;
  return providers.translate().translate(text, { from: 'en-IN', to: lang });
}

async function speakReply(
  textEn: string,
  lang: LangCode,
  saveFile: SaveFile,
): Promise<{ replyText: string; replyAudioUrl: string }> {
  const replyText = await fromEnglish(textEn, lang);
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
  reply: { textEn: string; lang: LangCode; saveFile: SaveFile };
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

function needsReadBack(field: 'name' | 'age' | 'duration' | 'answer' | 'correction' | 'phone', value: string | number): BoothContext['readBack'] {
  return {
    field,
    valueEn: String(value),
    textEn: `You said ${value}. Is that right?`,
  };
}

async function applyPendingQuestionAnswer(args: {
  session: { state: State };
  ctx: BoothContext;
  patientTextEn: string;
}): Promise<{ ctxNext: BoothContext; log: string }> {
  const q = args.ctx.pendingQuestion;
  if (!q) return { ctxNext: args.ctx, log: '' };

  const parsed = await parseAnswer({
    question: q.textEn,
    answerType: q.answerType as 'YES_NO' | 'NUMBER' | 'CHOICE' | 'TEXT',
    ...(q.choices ? { choices: q.choices } : {}),
    answerText: args.patientTextEn,
  });

  const ctxNext: BoothContext = {
    ...args.ctx,
    askedQuestionIds: Array.from(new Set([...(args.ctx.askedQuestionIds ?? []), q.id])),
    pendingQuestion: undefined,
  };

  if (parsed.kind === 'NUMBER' && typeof parsed.value === 'number') {
    ctxNext.readBack = needsReadBack('answer', parsed.value);
  }
  // Associated symptoms (YES to things like "cough?") are attached to symptomJson.associated.
  if (parsed.kind === 'YES' && q.category && q.category !== 'GENERAL') {
    const sym = ctxNext.symptomJson ?? { symptoms: [], associated: [], negatives: [] };
    sym.associated = Array.from(new Set([...(sym.associated ?? []), q.id]));
    ctxNext.symptomJson = sym;
  }
  if (parsed.kind === 'NO' && q.category && q.category !== 'GENERAL') {
    const sym = ctxNext.symptomJson ?? { symptoms: [], associated: [], negatives: [] };
    sym.negatives = Array.from(new Set([...(sym.negatives ?? []), q.id]));
    ctxNext.symptomJson = sym;
  }

  return {
    ctxNext,
    log: `parsed ${q.id} => ${parsed.kind}${parsed.value !== undefined ? ` (${parsed.value})` : ''}`,
  };
}

async function askNextQuestion(args: {
  sessionId: string;
  ctx: BoothContext;
  history: HistoryLite[];
  categories: string[];
  patient?: { sex?: 'MALE' | 'FEMALE' | 'OTHER'; age?: number };
}): Promise<PlannedQuestion | null> {
  // Track which questions the patient answered YES to, so chained follow-ups
  // ("which medicine?" after "allergic to any?") only unlock after an affirmative.
  const yesAnswers = (args.ctx.symptomJson?.associated ?? []);
  return planNextQuestion({
    symptomsEn: await patientHistoryText(args.sessionId),
    categories: args.categories,
    asked: args.ctx.askedQuestionIds,
    history: args.history,
    flags: args.ctx.flags,
    maxQuestions: MAX_QUESTIONS,
    historySkipMonths: HISTORY_SKIP_MONTHS,
    ...(args.patient ? { patient: { ...args.patient, yesAnswers } } : { patient: { yesAnswers } }),
  });
}

/**
 * One patient utterance → one AI reply. Handles STT, translation, red flags,
 * state advancement, TTS and persistence. Framework-agnostic: the route supplies
 * `saveFile`. See the guide D4 for the full state ladder.
 */
export async function handleTurn(args: HandleTurnArgs): Promise<UtteranceResponse> {
  const { sessionId, input, saveFile } = args;
  const loaded = await loadSession(sessionId);
  const { ctx, lang } = loaded;
  let session = loaded.session;

  // Session already terminal — EMERGENCY / END / RX_READY are post-questionnaire.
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
      const { replyText, replyAudioUrl } = await speakReply(
        'Sorry, I could not hear you. Please press and speak again.',
        lang,
        saveFile,
      );
      await saveUtterance({
        sessionId,
        speaker: 'AI',
        language: lang,
        textOriginal: replyText,
        textEn: 'Sorry, I could not hear you. Please press and speak again.',
        audioUrl: replyAudioUrl,
      });
      return {
        transcript: '',
        replyText,
        replyAudioUrl,
        state: session.state,
      };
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

  // 2. Deterministic red flags on all patient text so far.
  const allText = await patientHistoryText(sessionId);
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

  // The LLM redflag agent can only ADD flags — never remove them.
  let agentExtras: { label: string; evidence: string }[] = [];
  try {
    agentExtras = await runRedflagAgent(
      allText,
      ruleFlags.map((f) => f.label),
    );
  } catch (e) {
    console.warn('[booth-turn] redflag agent failed:', (e as Error).message);
  }
  const allFlags: Flag[] = [
    ...ruleFlags,
    ...agentExtras.map((f) => ({ ruleId: 'AGENT', label: f.label, evidence: f.evidence })),
  ];

  if (allFlags.length > 0) {
    const emergency = await enterEmergency({
      sessionId,
      ctx,
      flags: allFlags,
      cite: {
        kind: 'patient_statement',
        ref: patientUttId,
        label: `Patient said: "${textEn.slice(0, 120)}"`,
      },
      chiefComplaintEn: textEn,
      reply: { textEn: EMERGENCY_REPLY_EN, lang, saveFile },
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

  // 3. Read-back pending? parse YES/NO on current utterance.
  if (ctx.readBack) {
    const yn = await parseAnswer({
      question: ctx.readBack.textEn,
      answerType: 'YES_NO',
      answerText: textEn,
    });
    const ctxAfterConfirm: BoothContext = { ...ctx, readBack: undefined };
    const replyEn =
      yn.kind === 'YES'
        ? 'Thank you.'
        : `Sorry, please say ${ctx.readBack.field} again.`;
    await updateContext(sessionId, ctxAfterConfirm);
    const { replyText, replyAudioUrl } = await speakReply(replyEn, lang, saveFile);
    await saveUtterance({
      sessionId,
      speaker: 'AI',
      language: lang,
      textOriginal: replyText,
      textEn: replyEn,
      audioUrl: replyAudioUrl,
    });
    return {
      transcript: textOriginal,
      replyText,
      replyAudioUrl,
      state: session.state,
    };
  }

  // 4. State-specific logic.
  let ctxNext: BoothContext = ctx;
  let replyEn = 'Thank you.';
  let newState: State = session.state;
  let readBackResponse: UtteranceResponse['readBack'] | undefined;

  if (session.state === 'CHIEF_COMPLAINT') {
    let symptomJson = ctx.symptomJson;
    try {
      symptomJson = await runIntake(textEn);
    } catch (e) {
      console.warn('[booth-turn] intake agent failed:', (e as Error).message);
    }

    const rulesHits = (symptomJson?.symptoms ?? [])
      .flatMap((s) => categoriesFor(s.name))
      .concat((symptomJson?.associated ?? []).flatMap((a) => categoriesFor(a)));
    let categories = Array.from(new Set(rulesHits));

    // Doctor-only considerations: fill a gap only if rules found nothing, or as enrichment.
    let considerationsForDoctor: { category: string; rationale: string }[] = [];
    if (categories.length === 0) {
      try {
        considerationsForDoctor = await runConsiderationsWithRationale(textEn);
        categories = considerationsForDoctor.map((it) => it.category);
      } catch (e) {
        console.warn('[booth-turn] considerations agent failed:', (e as Error).message);
      }
    }
    if (categories.length === 0) categories = ['GENERAL'];

    ctxNext = {
      ...ctx,
      ...(symptomJson ? { symptomJson } : {}),
      categories,
      ...(considerationsForDoctor.length
        ? { pendingQuestion: undefined }
        : {}),
    };
    // Low-confidence STT or symptom duration → read-back (R6).
    const firstSymptom = symptomJson?.symptoms?.[0];
    if (firstSymptom?.duration) {
      ctxNext.readBack = {
        field: 'duration',
        valueEn: firstSymptom.duration,
        textEn: `You said ${firstSymptom.duration}. Is that right?`,
      };
      readBackResponse = { text: ctxNext.readBack.textEn, field: 'duration' };
    } else if (sttConfidence < STT_CONFIDENCE_THRESHOLD && input.kind === 'voice') {
      ctxNext.readBack = {
        field: 'correction',
        valueEn: textEn,
        textEn: `I heard: ${textEn}. Is that right?`,
      };
      readBackResponse = { text: ctxNext.readBack.textEn, field: 'correction' };
    }

    // CHIEF_COMPLAINT → REDFLAG_CHECK → ADAPTIVE_QUESTIONS (red flags already passed).
    await setState(sessionId, session.state, 'REDFLAG_CHECK');
    await setState(sessionId, 'REDFLAG_CHECK', 'ADAPTIVE_QUESTIONS');
    newState = 'ADAPTIVE_QUESTIONS';

    // Ask the first adaptive question now. If we have a readBack pending, ask that instead.
    if (ctxNext.readBack) {
      replyEn = ctxNext.readBack.textEn;
    } else {
      const q = await askNextQuestion({
        sessionId,
        ctx: ctxNext,
        history: loaded.history,
        categories,
        ...(session.patient ? { patient: { sex: session.patient.sex as 'MALE' | 'FEMALE' | 'OTHER', age: session.patient.age } } : {}),
      });
      if (q) {
        ctxNext.pendingQuestion = q;
        replyEn = q.textEn;
      } else {
        await setState(sessionId, 'ADAPTIVE_QUESTIONS', 'VITALS');
        newState = 'VITALS';
        replyEn = CONTINUE_TO_VITALS_EN;
      }
    }
  } else if (session.state === 'ADAPTIVE_QUESTIONS') {
    const after = await applyPendingQuestionAnswer({ session, ctx, patientTextEn: textEn });
    ctxNext = after.ctxNext;
    const categories = ctxNext.categories ?? ['GENERAL'];
    if (ctxNext.readBack) {
      replyEn = ctxNext.readBack.textEn;
      readBackResponse = { text: ctxNext.readBack.textEn, field: ctxNext.readBack.field };
    } else {
      const q = await askNextQuestion({
        sessionId,
        ctx: ctxNext,
        history: loaded.history,
        categories,
        ...(session.patient ? { patient: { sex: session.patient.sex as 'MALE' | 'FEMALE' | 'OTHER', age: session.patient.age } } : {}),
      });
      if (q) {
        ctxNext.pendingQuestion = q;
        replyEn = q.textEn;
      } else {
        await setState(sessionId, session.state, 'VITALS');
        newState = 'VITALS';
        replyEn = CONTINUE_TO_VITALS_EN;
      }
    }
  } else {
    // Any other state: acknowledge and defer to the operator panel.
    replyEn = 'Thank you. Please tap on the screen to continue.';
  }

  await updateContext(sessionId, ctxNext);

  const { replyText, replyAudioUrl } = await speakReply(replyEn, lang, saveFile);
  await saveUtterance({
    sessionId,
    speaker: 'AI',
    language: lang,
    textOriginal: replyText,
    textEn: replyEn,
    audioUrl: replyAudioUrl,
  });

  return {
    transcript: textOriginal,
    replyText,
    replyAudioUrl,
    state: newState,
    ...(readBackResponse ? { readBack: readBackResponse } : {}),
  };
}
