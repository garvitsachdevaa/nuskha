import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { classifyDigit, classifySpeech, dangerSigns, declineCall, getTurn, readScript, respond, walk, type Outcome } from '@nuskha/domain';
import { checkTeachback, classifyFollowup } from '@nuskha/agents';
import { KeyNotSetError, providers } from '@nuskha/providers';
import { withKeyHandling } from '@/lib/api';
import { isLang, orNotice, translateText } from '../../../../doctor/_lib/speech';
import { telephonyGate } from '../../../_lib/gate';

export const dynamic = 'force-dynamic';

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const DIGITS = /^[0-9*#]$/;

// POST /api/telephony/calls/[id]/respond
//   { action: 'answer' | 'decline' }        → pick up / reject the ringing call
//   { stepId, digit }                       → keypad answer
//   multipart { stepId, audio }             → spoken answer (STT → English → classify; needs a speech key)
// Returns the next turn to play.
export const POST = withKeyHandling(async (req: Request, ctx: RouteContext<'/api/telephony/calls/[id]/respond'>) => {
  const gate = telephonyGate();
  if (gate) return gate;
  const { id } = await ctx.params;

  const call = await prisma.callLog.findUnique({ where: { id } });
  if (!call) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const script = readScript(call);
  if (!script) return NextResponse.json({ error: 'NOT_READY' }, { status: 409 });

  const type = req.headers.get('content-type') ?? '';
  let stepId = '';
  let digit: string | null = null;
  let audio: Blob | null = null;

  if (type.includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    stepId = String(form?.get('stepId') ?? '');
    const a = form?.get('audio');
    audio = a instanceof Blob && a.size > 0 ? a : null;
    if (!audio) return NextResponse.json({ error: 'NO_AUDIO' }, { status: 400 });
    if (audio.size > MAX_AUDIO_BYTES) return NextResponse.json({ error: 'AUDIO_TOO_LARGE' }, { status: 400 });
  } else {
    const body = (await req.json().catch(() => null)) as { action?: unknown; stepId?: unknown; digit?: unknown } | null;
    if (body?.action === 'answer') {
      const t = await getTurn(id, { answer: true });
      return 'error' in t ? NextResponse.json(t, { status: 409 }) : NextResponse.json(t);
    }
    if (body?.action === 'decline') {
      await declineCall(id);
      return NextResponse.json({ callId: id, declined: true, end: true });
    }
    stepId = typeof body?.stepId === 'string' ? body.stepId : '';
    digit = typeof body?.digit === 'string' && DIGITS.test(body.digit) ? body.digit : null;
    if (!digit) return NextResponse.json({ error: 'INVALID_DIGIT' }, { status: 400 });
  }

  const gather = walk(script.steps, call.stepIndex).gatherStep;
  if (!gather?.gather || gather.id !== stepId) {
    const t = await getTurn(id); // stale or duplicate submit: replay the current turn
    return 'error' in t ? NextResponse.json(t, { status: 409 }) : NextResponse.json(t);
  }
  const expect = gather.gather.expect;

  // Keypad.
  if (digit) {
    const outcome = classifyDigit(expect, digit);
    const answerText = expect === 'FREE' && (outcome === 'YES' || outcome === 'NO') ? (outcome === 'YES' ? 'Yes' : 'No') : undefined;
    const t = await respond(id, { stepId, outcome: expect === 'FREE' && answerText ? 'DEFAULT' : outcome, digit, transcript: answerText, transcriptEn: answerText });
    return 'error' in t ? NextResponse.json(t, { status: 409 }) : NextResponse.json(t);
  }

  // Speech: transcribe in the call's language (throws KeyNotSetError → 503 if no speech key).
  const lang = isLang(call.language) ? call.language : 'en-IN';
  const buf = Buffer.from(await audio!.arrayBuffer());
  const stt = await providers.stt().stt(buf, { language: lang, mimeType: audio!.type || 'audio/webm' });
  const transcript = stt.text.trim();
  const en = lang === 'en-IN' ? { value: transcript } : await orNotice(() => translateText(transcript, lang, 'en-IN'));
  const transcriptEn = en.value ?? '';

  let outcome: Outcome = classifySpeech(expect, [transcript, transcriptEn]);
  if (outcome !== 'STOP' && expect === 'TEACHBACK') {
    try {
      outcome = await checkTeachback({ itemDescription: gather.teachback?.description ?? '', patientWordsEn: transcriptEn || transcript });
    } catch (e) {
      if (!(e instanceof KeyNotSetError)) throw e;
      outcome = 'UNCLEAR'; // no AI key: be conservative (re-explain, then a human callback)
    }
  }
  if (outcome !== 'STOP' && expect === 'FEELING') {
    // R7: deterministic danger screen first (any hit → DANGER), then the follow-up agent.
    if (dangerSigns([transcript, transcriptEn]).length) outcome = 'DANGER';
    else {
      try {
        outcome = await classifyFollowup(transcriptEn || transcript);
      } catch (e) {
        if (!(e instanceof KeyNotSetError)) throw e;
        outcome = 'UNCLEAR'; // no AI key: ask again, then a human callback (keypad 1/2/3 still works)
      }
    }
  }
  if (!transcript && outcome !== 'STOP') outcome = 'UNCLEAR';

  const t = await respond(id, { stepId, outcome, transcript, transcriptEn });
  return 'error' in t ? NextResponse.json(t, { status: 409 }) : NextResponse.json({ ...t, heard: { transcript, transcriptEn, outcome } });
});
