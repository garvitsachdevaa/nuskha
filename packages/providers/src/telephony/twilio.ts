// Real telephony via Twilio (Abhinav, A8). Plain REST (no SDK). Credentials only through requireKey.
// VERIFY against the current Twilio docs before use; calls to Indian numbers usually need a verified
// caller ID / business KYC. The phone simulator stays the default (TELEPHONY_PROVIDER=auto picks Twilio
// only when TWILIO_AUTH_TOKEN is set).
import type { TelephonyProvider } from './types';
import { requireKey } from '../keys';

/** 10-digit Indian mobile → +91…; anything already in E.164 is kept. */
export function toE164India(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  const d = digits.replace(/^0+/, '');
  if (d.length === 10) return `+91${d}`;
  if (d.length === 12 && d.startsWith('91')) return `+${d}`;
  return `+${d}`;
}

export function publicBaseUrl(): string {
  return (process.env.APP_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
}

export const twilioTelephony: TelephonyProvider = {
  async placeCall({ callId, to }) {
    const token = requireKey('TWILIO_AUTH_TOKEN', 'Real phone calls (Twilio)');
    const sid = requireKey('TWILIO_ACCOUNT_SID', 'Real phone calls (Twilio)');
    const from = requireKey('TWILIO_FROM_NUMBER', 'Real phone calls (Twilio)');
    const base = publicBaseUrl();
    if (!base.startsWith('https://')) {
      console.warn('[twilio] APP_BASE_URL is not public https; Twilio cannot reach the webhooks (use a tunnel).');
    }
    const q = `callId=${encodeURIComponent(callId)}`;
    const body = new URLSearchParams({
      To: toE164India(to),
      From: from,
      Url: `${base}/api/telephony/twilio/voice?${q}`,
      Method: 'POST',
      StatusCallback: `${base}/api/telephony/twilio/status?${q}`,
      StatusCallbackMethod: 'POST',
      Timeout: '45',
    });
    for (const ev of ['initiated', 'ringing', 'answered', 'completed']) body.append('StatusCallbackEvent', ev);
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Calls.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });
    if (!r.ok) throw new Error(`Twilio call failed ${r.status}: ${(await r.text()).slice(0, 300)}`);
  },
};
