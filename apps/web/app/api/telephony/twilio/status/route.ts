import { NextResponse } from 'next/server';
import { prisma } from '@nuskha/db';
import { declineCall } from '@nuskha/domain';
import { readTwilioRequest } from '../../_lib/twilio';

export const dynamic = 'force-dynamic';

// POST /api/telephony/twilio/status?callId=…  (Twilio call status callback)
// no-answer / busy / failed / canceled → NO_ANSWER, so the retry sweeps (A6/A7) pick it up.
// completed with the script unfinished (patient hung up mid-call) → NO_ANSWER as well.
export async function POST(req: Request) {
  const tw = await readTwilioRequest(req);
  if (!tw.ok) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const callId = tw.query.get('callId') ?? '';
  const status = (tw.params.CallStatus ?? '').toLowerCase();

  if (['no-answer', 'busy', 'failed', 'canceled'].includes(status)) {
    await declineCall(callId);
  } else if (status === 'completed') {
    await prisma.callLog.updateMany({ where: { id: callId, status: { in: ['RINGING', 'ANSWERED'] } }, data: { status: 'NO_ANSWER' } });
  }
  return new NextResponse(null, { status: 204 });
}
