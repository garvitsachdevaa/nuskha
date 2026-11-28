import { NextResponse } from 'next/server';

/**
 * The call routes are driven by the phone simulator (no login: it plays the patient's phone).
 * Allowed only in demo mode until A8 adds the real telephony provider's signed webhooks.
 */
export function telephonyGate(): Response | null {
  if (process.env.DEMO_MODE === 'false') return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return null;
}
