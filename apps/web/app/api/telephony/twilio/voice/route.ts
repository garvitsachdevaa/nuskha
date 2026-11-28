import { NextResponse } from 'next/server';
import { getTurn } from '@nuskha/domain';
import { readTwilioRequest, twimlHangup, twimlTurn } from '../../_lib/twilio';

export const dynamic = 'force-dynamic';

// POST /api/telephony/twilio/voice?callId=…  (Twilio: the patient picked up)
// Signed by Twilio (X-Twilio-Signature); 404 when Twilio isn't configured. Plays the first turn.
export async function POST(req: Request) {
  const tw = await readTwilioRequest(req);
  if (!tw.ok) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const callId = tw.query.get('callId') ?? '';
  const t = await getTurn(callId, { answer: true });
  if ('error' in t) return twimlHangup();
  return twimlTurn(t);
}
