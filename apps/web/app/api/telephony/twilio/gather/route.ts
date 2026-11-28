import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { getTurn, readScript, respond, walk } from '@nuskha/domain';
import { readTwilioRequest, twimlHangup, twimlTurn } from '../../_lib/twilio';
import { fromDigit, fromWords } from '../../_lib/answer';

export const dynamic = 'force-dynamic';

// POST /api/telephony/twilio/gather?callId=…&stepId=…[&timeout=1]
// Twilio posts the caller's keypad digit (Digits) or its own speech recognition (SpeechResult).
// Same classification as the phone simulator; no input before the timeout → UNCLEAR.
export async function POST(req: Request) {
  const tw = await readTwilioRequest(req);
  if (!tw.ok) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const callId = tw.query.get('callId') ?? '';
  const stepId = tw.query.get('stepId') ?? '';

  const call = await prisma.callLog.findUnique({ where: { id: callId } });
  const script = call ? readScript(call) : null;
  if (!call || !script) return twimlHangup();

  const gather = walk(script.steps, call.stepIndex).gatherStep;
  if (!gather?.gather || gather.id !== stepId) {
    const t = await getTurn(callId); // duplicate/stale webhook: replay the current turn
    return 'error' in t ? twimlHangup() : twimlTurn(t);
  }

  const digit = (tw.params.Digits ?? '').trim();
  const speech = (tw.params.SpeechResult ?? '').trim();
  const c = digit
    ? fromDigit(gather, digit.slice(0, 1))
    : speech
      ? await fromWords(gather, speech, call.language)
      : { outcome: 'UNCLEAR' as const };

  const t = await respond(callId, { stepId, ...c });
  return 'error' in t ? twimlHangup() : twimlTurn(t);
}
